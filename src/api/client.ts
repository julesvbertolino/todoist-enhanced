import { pauseKey, pauseUntil, rememberPause, retryDelay } from './throttle';
export { resetRetryPauses, retryDeadline, pauseForServer, retryDelay } from './throttle';
import { sessionSignal } from './session';
import { networkTurn, recordNetworkAttempt } from './networkPolicy';
import { auth } from './auth';
import { accountOnDevice } from '@/lib/accountWatch';

export const API_BASE = 'https://api.todoist.com/api/v1';

/** What Todoist puts in the body of a refusal. */
interface TodoistErrorBody {
  error?: string;
  error_tag?: string;
  error_code?: number;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  private get parsedBody(): TodoistErrorBody {
    return (this.body && typeof this.body === 'object' ? this.body : {}) as TodoistErrorBody;
  }

  /**
   * The token is missing, wrong, or has been revoked.
   *
   * 401 always means that. 403 does not: Todoist also answers 403 when a
   * command is against the rules of the account's plan, and reading that as a
   * bad token both hid the real reason and signed the user out over it. A 403
   * only counts as an auth failure when the body says so.
   */
  get isAuthError(): boolean {
    if (this.status === 401) return true;
    if (this.status !== 403) return false;
    if (this.parsedBody.error_code === 477) return true;
    const tag = `${this.parsedBody.error_tag ?? ''} ${this.parsedBody.error ?? ''}`.toLowerCase();
    return /(?:invalid|expired|revoked|missing)[_ -]?(?:access[_ -]?)?token|not[_ -]?authenticated|authentication[_ -]?(?:failed|required)|unauthorized/.test(tag);
  }

  /**
   * Todoist has refused this and will refuse it again.
   *
   * A refusal is a fact about the request, not about the network, so the
   * change must be rolled back and the command dropped rather than queued to
   * be retried for ever.
   */
  get isInvalidSyncToken(): boolean {
    return this.parsedBody.error_tag === 'INVALID_SYNC_TOKEN';
  }

  get isRefusal(): boolean {
    return this.status >= 400 && this.status < 500 && this.status !== 429 && !this.isAuthError;
  }

  /** What Todoist actually said, for showing to the person who asked. */
  get detail(): string {
    const { error, error_tag: tag } = this.parsedBody;
    if (error) return error;
    if (typeof this.body === 'string' && this.body.trim()) return this.body.trim();
    if (tag) return tag.replace(/_/g, ' ').toLowerCase();
    return this.message;
  }
}

export class NotConnectedError extends Error {
  constructor() {
    super('No Todoist token is configured.');
    this.name = 'NotConnectedError';
  }
}

/**
 * A request that has not answered in this long is treated as a lost network.
 *
 * `fetch` has no limit of its own, and a stalled connection — a captive
 * portal, a laptop waking up, a phone changing networks — can hang for
 * minutes or for ever. While it hangs no other sync starts, so the app sat on
 * "syncing" until it was reloaded.
 */
export const REQUEST_TIMEOUT_MS = 20_000;

/** Thrown when Todoist did not answer in time. Handled like being offline. */
export class TimeoutError extends Error {
  constructor() {
    super('Todoist did not answer in time.');
    this.name = 'TimeoutError';
  }
}

/** The caller's signal and a deadline, as one signal, on browsers without `AbortSignal.any`. */
function withDeadline(signal: AbortSignal | undefined, ms: number): {
  signal: AbortSignal; timedOut: () => boolean; done: () => void;
} {
  const controller = new AbortController();
  let expired = false;
  const timer = setTimeout(() => { expired = true; controller.abort(); }, ms);
  const forward = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', forward, { once: true });
  }
  return {
    signal: controller.signal,
    timedOut: () => expired,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forward);
    },
  };
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Sent as a form body, which is what the sync endpoint expects. */
  form?: Record<string, string>;
  json?: unknown;
  upload?: FormData;
  query?: Record<string, string | number | undefined>;
  signal?: AbortSignal;
  /** How many times to retry on 429 or a 5xx. */
  retries?: number;
  /** How long to wait for an answer; the first full sync of a big account needs longer. */
  timeoutMs?: number;
}

/**
 * The longest Todoist's "retry after" is obeyed for.
 *
 * While a sync waits, its state stays "syncing" and no other sync starts, so a
 * `Retry-After` of minutes (times three attempts) froze syncing for that long
 * with nothing on screen to say why. Asked for more than this, the call gives
 * up at once instead: a 429 is not a refusal, so the writes stay queued and
 * the next poll, or the next reconnect, tries again (#133).
 */
export const MAX_RETRY_WAIT_MS = 30_000;

/** The longest a call waits for its turn behind others before it is treated as unreachable. */
const QUEUE_WAIT_MS = 90_000;


const aborted = () => new DOMException('Aborted', 'AbortError');

/** Waits, and stops waiting the moment the caller gives up on the request. */
const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) { reject(aborted()); return; }
  const onAbort = () => { clearTimeout(timer); reject(aborted()); };
  const timer = setTimeout(() => {
    signal?.removeEventListener('abort', onAbort);
    resolve();
  }, ms);
  signal?.addEventListener('abort', onAbort, { once: true });
});

/**
 * One call to Todoist.
 *
 * Honours the `retry_after` the API sends with a 429 rather than guessing, and
 * backs off on server errors. Auth failures are never retried: the token is
 * wrong and trying again cannot fix it.
 */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (import.meta.env.DEV && import.meta.env.VITE_RECAP_PREVIEW === '1') {
    const method = options.method ?? 'GET';
    const syncRead = path === '/sync' && method === 'POST' && !options.form?.commands && !options.json && !options.upload;
    if (method !== 'GET' && !syncRead) throw new Error('Writes are disabled in the local recap preview');
  }
  const session = sessionSignal();
  const controller = new AbortController();
  const forward = () => controller.abort();
  session.addEventListener('abort', forward, { once: true });
  options.signal?.addEventListener('abort', forward, { once: true });
  if (session.aborted || options.signal?.aborted) controller.abort();
  const signal = controller.signal;
  try {
  const owner = accountOnDevice();
  let token = await auth.getToken();
  if (signal.aborted) throw aborted();
  if (!token) throw new NotConnectedError();
  let renewed = false;

  const {
    method = 'GET', form, json, upload, query, retries = 3, timeoutMs = REQUEST_TIMEOUT_MS,
  } = options;

  const url = new URL(`${API_BASE}${path}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
    }
  }

  const headers: Record<string, string> = {};
  let body: string | FormData | undefined;

  if (form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(form).toString();
  } else if (upload) {
    body = upload;
  } else if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  }

  let attempt = 0;
  for (;;) {
    // A caller that has left has nothing to wait for and nothing to send.
    if (signal?.aborted) throw aborted();
    const key = pauseKey();
    const remaining = pauseUntil(key) - Date.now();
    if (remaining > MAX_RETRY_WAIT_MS) throw new ApiError('Todoist asked us to wait before retrying', 429);
    if (remaining > 0) await sleep(remaining, signal);
    // Never send a queued request after another window switches accounts.
    if (owner !== accountOnDevice()) throw new Error('Account changed while the request was waiting');
    /* Two separate clocks. Waiting for the shared network turn (other calls,
       other windows) is bounded by QUEUE_WAIT_MS and never looks like a lost
       network on its own; the request deadline starts only once this call is
       sent, and covers the whole answer, body included: a response that starts
       and then stalls is as stuck as one that never starts. */
    const queued = withDeadline(signal, QUEUE_WAIT_MS);
    let response: Response;
    let text: string;
    try {
      const priority = path.startsWith('/sync') ? (form?.commands ? 2 : 1) : 0;
      ({ response, text } = await networkTurn(async () => {
        queued.done();
        if (owner !== accountOnDevice()) throw new Error('Account changed while the request was waiting');
        const blocked = pauseUntil(key) - Date.now();
        if (blocked > 0) throw new ApiError('Todoist asked us to wait before retrying', 429);
        const deadline = withDeadline(signal, timeoutMs);
        try {
          recordNetworkAttempt(priority);
          const response = await fetch(url, {
            method, headers: { ...headers, Authorization: `Bearer ${token}` }, body,
            signal: deadline.signal,
          });
          const text = await response.text();
          // Publish the pause before releasing the shared network turn.
          if (response.status === 429) {
            const asked = retryDelay(response.headers.get('retry-after'), text);
            const wait = asked ?? Math.min(MAX_RETRY_WAIT_MS, 2 ** attempt * 1000) * (0.8 + Math.random() * 0.4);
            rememberPause(key, Date.now() + wait);
          }
          return { response, text };
        } catch (error) {
          if (deadline.timedOut()) throw new TimeoutError();
          throw error;
        } finally {
          deadline.done();
        }
      }, priority, queued.signal));
    } catch (error) {
      if (queued.timedOut()) throw new TimeoutError();
      throw error;
    } finally {
      queued.done();
    }

    /* A signed-in access token lasts an hour; one that ran out between the
       check and the request is renewed once and the request tried again. */
    if (response.status === 401 && !renewed) {
      renewed = true;
      const next = await auth.renewAfterRefusal(token);
      if (next) {
        token = next;
        continue;
      }
    }

    if (response.ok) {
      if (response.status === 204 || !text) return undefined as T;
      try {
        return JSON.parse(text) as T;
      } catch {
        /* Not an ApiError, so callers treat it like a network problem and try
           again later instead of reading it as a refusal. */
        throw new Error('Todoist sent an answer that could not be read.');
      }
    }

    const refusal = (): ApiError => {
      let parsed: unknown;
      try {
        parsed = text ? JSON.parse(text) : undefined;
      } catch {
        parsed = text;
      }
      return new ApiError(
        `Todoist responded ${response.status}`,
        response.status,
        parsed,
      );
    };

    const retriable = response.status === 429 || response.status >= 500;
    const asked = retryDelay(response.headers.get('retry-after'), text);
    if (response.status === 429) {
      // Even the last attempt must leave its deadline for the next caller.
      const delay = asked ?? Math.min(MAX_RETRY_WAIT_MS, 2 ** attempt * 1000) * (0.8 + Math.random() * 0.4);
      rememberPause(key, Date.now() + delay);
    }
    if (!retriable || attempt >= retries) throw refusal();
    if (asked !== null && asked > MAX_RETRY_WAIT_MS) throw refusal();

    /* Without an instruction, exponential backoff, spread a little: several
       windows sent together (Insights sends four) would otherwise all back off
       by the same amount and come back at the same instant. */
    const waitMs = asked ?? Math.min(MAX_RETRY_WAIT_MS, 2 ** attempt * 1000) * (0.8 + Math.random() * 0.4);

    await sleep(waitMs, signal);
    attempt += 1;
  }
  } finally {
    session.removeEventListener('abort', forward);
    options.signal?.removeEventListener('abort', forward);
  }
}
