import { request, ApiError } from './client';
import { sharedRead } from './sharedRead';
import { accountOnDevice } from '@/lib/accountWatch';
import { normalise, type ActivityEvent, type ActivityQuery } from '@/domain/activity';

/**
 * Reading the activity log (#440).
 *
 * Only ever asked for by a person opening a log, one page at a time, and a
 * further page only when they ask for it. Nothing here runs for an element
 * that is merely on screen (AGENTS.md). Identical reads in flight, or made in
 * the last ten seconds, share one request.
 */
export const PAGE_SIZE = 30;
/** The most pages one log will ever load: a long history is narrowed, not walked. */
export const MAX_PAGES = 6;

interface Response {
  results?: ActivityEvent[];
  events?: ActivityEvent[];
  next_cursor?: string | null;
}

export interface ActivityPage { events: ActivityEvent[]; next: string | null }

export async function fetchActivityPage(query: ActivityQuery, cursor: string | null, signal?: AbortSignal): Promise<ActivityPage> {
  const key = JSON.stringify(['activity', query, cursor]);
  return sharedRead(accountOnDevice(), key, signal, async (shared) => {
    const response = await request<Response>('/activities', {
      query: {
        object_type: query.objectType,
        object_id: query.objectId,
        parent_project_id: query.parentProjectId,
        parent_item_id: query.parentItemId,
        event_type: query.eventType,
        initiator_id: query.initiatorId,
        date_from: query.since,
        limit: PAGE_SIZE,
        cursor: cursor ?? undefined,
      },
      signal: shared,
      retries: 1,
    });
    return { events: (response.results ?? response.events ?? []).map(normalise), next: response.next_cursor ?? null };
  });
}

/** Todoist refuses the log (or part of it) on a plan that does not include it. */
export const isPlanRefusal = (error: unknown): boolean => error instanceof ApiError && (error.status === 402 || error.status === 403);
