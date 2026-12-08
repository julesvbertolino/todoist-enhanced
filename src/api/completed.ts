import { CursorGuard } from './pagination';
import { ApiError, request } from './client';
import type { CompletedItem } from '@/domain/types';
import { addDays, differenceInCalendarDays, min as earliest } from 'date-fns';
import { accountOnDevice } from '@/lib/accountWatch';
import { sharedRead } from './sharedRead';

/**
 * Reading history, for Insights.
 *
 * Todoist caps how wide a single completed-tasks query may be, so a long
 * period is walked in windows and stitched back together. Each window is also
 * paginated by cursor.
 */

/**
 * How wide one completed-tasks query is.
 *
 * The v1 docs allow a range of "up to 3 months". Eighty-nine days stays inside
 * that whichever three months are meant, and makes a year five windows
 * instead of the nine it took at 42.
 */
const WINDOW_DAYS = 89;
/** The narrowest a window is halved to before a refusal is taken as final. */
const MIN_WINDOW_DAYS = 7;
const PAGE_LIMIT = 200;
/**
 * How many windows are in the air at once.
 *
 * A year is nine windows and was nine round trips end to end, each waiting for
 * the one before it to finish — which is most of why a year of Insights took
 * as long as it did. Four at a time is several times faster and still well
 * short of anything Todoist rate-limits.
 */
const CONCURRENT_WINDOWS = 4;

/** Narrows a query to one project, for a page that shows only its own. */
export interface CompletedScope {
  project_id?: string;
}

interface CompletedResponse {
  items: CompletedItem[];
  next_cursor?: string | null;
}

/** What a read of the history asks for beyond the completed tasks themselves. */
export interface CompletedOptions {
  /**
   * Counts every completion of a recurring task too (#331). Todoist's
   * by-completion-date list leaves them out, so Insights asks for them; the
   * pages that count a project's finished tasks do not, as Todoist's own
   * project figure does not.
   */
  recurring?: boolean;
  /**
   * Every completion, for the yearly recap: fail instead of silently omitting
   * recurring completions, and also count the occurrences of a task that is no
   * longer recurring and the completions of a deleted task.
   */
  requireRecurring?: boolean;
  /**
   * Called as each part of the read is finished: `done` of `total` steps,
   * where a step is one window of the period on one endpoint. The total is
   * known before the first request, so the share is real and never
   * estimated; it only moves forward.
   */
  onProgress?: (done: number, total: number) => void;
}

/** How many steps `onProgress` counts for a period, known before anything is asked. */
export function readSteps(since: Date, until: Date, options: Pick<CompletedOptions, 'recurring'> = {}): number {
  const windows = differenceInCalendarDays(until, since) <= WINDOW_DAYS ? 1 : windowsOf(since, until, WINDOW_DAYS).length;
  return windows * (options.recurring ? 2 : 1);
}

async function fetchWindow(
  since: Date,
  until: Date,
  signal?: AbortSignal,
  scope: CompletedScope = {},
  maxPages = 1000,
): Promise<CompletedItem[]> {
  const out: CompletedItem[] = [];
  let cursor: string | undefined;
  const guard = new CursorGuard(maxPages - 1);

  do {
    const page = await request<CompletedResponse>('/tasks/completed/by_completion_date', {
      /* Exact instants, never bare dates (#131). A bare date is read as
         midnight UTC and the end of a range is not included, so a range that
         ended on a day left that whole day out: a day asked for as
         `since=D&until=D` was an empty window and showed nothing, the last day
         of every period was missing, and the first hours of a period in a
         zone ahead of UTC fell before it. Ranges are local start and end of
         day, so their instants are exactly the period the person sees. */
      query: {
        since: since.toISOString(),
        until: until.toISOString(),
        limit: PAGE_LIMIT,
        cursor,
        ...scope,
      },
      signal,
    });
    out.push(...(page.items ?? []));
    guard.next(page.next_cursor);
    cursor = page.next_cursor ?? undefined;
  } while (cursor);

  return out;
}

/**
 * Cuts a period into consecutive windows of at most `days`.
 *
 * Contiguous on instants: each window ends where the next begins, so no
 * moment of the period is left between two of them. Something completed
 * exactly on a boundary is fetched twice, and `unique` takes the repeat out.
 */
export function windowsOf(since: Date, until: Date, days: number): Array<{ since: Date; until: Date }> {
  const windows: Array<{ since: Date; until: Date }> = [];
  let cursorDate = since;
  while (cursorDate < until) {
    const windowEnd = earliest([addDays(cursorDate, days), until]);
    windows.push({ since: cursorDate, until: windowEnd });
    cursorDate = windowEnd;
  }
  return windows;
}

/** The same completion to the second, whichever endpoint reported it. */
const instant = (at: string) => { const t = Date.parse(at); return Number.isFinite(t) ? Math.floor(t / 1000) : at; };

/** The same completion once, however many windows reached it. */
function unique(items: CompletedItem[]): CompletedItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.id}:${instant(item.completed_at)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * One window, narrowed if Todoist says it is too wide.
 *
 * The range the endpoint accepts is a documented number that has already
 * moved once. If it moves again, a refusal about the range halves the window
 * and tries again, so the page gets slower rather than empty.
 */
async function fetchRange(
  since: Date,
  until: Date,
  days: number,
  signal?: AbortSignal,
  scope: CompletedScope = {},
  options: CompletedOptions = {},
  /** Told once per step finished; only the whole window reports, never a narrower retry inside it. */
  step?: () => void,
): Promise<CompletedItem[]> {
  let main: CompletedItem[];
  const inner = step ? { ...options, onProgress: undefined } : options;
  try {
    main = (await fetchWindow(since, until, signal, scope, options.requireRecurring ? 50 : 1000)).map((item) => ({ ...item, is_recurring: false }));
  } catch (error) {
    const narrower = Math.floor(days / 2);
    if (!(error instanceof ApiError) || error.status !== 400 || narrower < MIN_WINDOW_DAYS) throw error;
    const results: CompletedItem[] = [];
    for (const window of windowsOf(since, until, narrower)) {
      results.push(...await fetchRange(window.since, window.until, narrower, signal, scope, inner));
    }
    for (let i = 0; i < (options.recurring ? 2 : 1); i += 1) step?.();
    return unique(results);
  }
  step?.();
  if (!options.recurring) return unique(main);
  /* The older endpoint's reading is in its own chunk: most pages never need
     it, and every visitor would otherwise download it first (#370). */
  const reading = await import('./completedRecurring').catch((error: unknown) => {
    // A page that can do without them keeps its plain completions, as when the endpoint fails.
    if (options.requireRecurring) throw error;
    return null;
  });
  if (!reading) { step?.(); return unique(main); }
  return reading.withRecurring(main, since, until, signal, scope, options, step);
}

export async function fetchCompleted(
  since: Date,
  until: Date,
  signal?: AbortSignal,
  scope: CompletedScope = {},
  options: CompletedOptions = {},
): Promise<CompletedItem[]> {
  /* Only the moving "now" endpoint is allowed ten seconds of staleness.
     Fixed historical boundaries remain exact, and a shared result is clipped
     to this caller's range so a later query cannot include earlier completions. */
  const end = until.getTime();
  const nearNow = Math.abs(Date.now() - end) < 10_000;
  const query = JSON.stringify([since.getTime(), nearNow ? `now:${Math.floor(end / 10_000)}` : end, scope.project_id ?? null, Boolean(options.recurring), Boolean(options.requireRecurring)]);
  const items = await sharedRead(accountOnDevice(), query, signal, (sharedSignal) => fetchCompletedUnshared(since, until, sharedSignal, scope, options));
  return items.filter((item) => {
    const completed = Date.parse(item.completed_at);
    return !Number.isFinite(completed) || (completed >= since.getTime() && completed <= end);
  });
}

async function fetchCompletedUnshared(
  since: Date, until: Date, signal: AbortSignal, scope: CompletedScope, options: CompletedOptions,
): Promise<CompletedItem[]> {
  const span = differenceInCalendarDays(until, since);
  const total = readSteps(since, until, options);
  let done = 0;
  const step = options.onProgress ? () => { done = Math.min(total, done + 1); options.onProgress!(done, total); } : undefined;
  const finish = async (items: CompletedItem[]) => options.requireRecurring ? (await import('./completedRecurring')).withoutReopened(items) : items;
  if (span <= WINDOW_DAYS) return finish(await fetchRange(since, until, WINDOW_DAYS, signal, scope, options, step));

  // Work out every window first, then fetch them a few at a time.
  const windows = windowsOf(since, until, WINDOW_DAYS);

  const results: CompletedItem[] = [];
  for (let at = 0; at < windows.length; at += CONCURRENT_WINDOWS) {
    const batch = windows.slice(at, at + CONCURRENT_WINDOWS);
    const pages = await Promise.all(
      batch.map((window) => fetchRange(window.since, window.until, WINDOW_DAYS, signal, scope, options, step)),
    );
    for (const page of pages) results.push(...page);
  }

  // Windows meet at a boundary instant, so what is completed on one is in two.
  return finish(unique(results));
}
