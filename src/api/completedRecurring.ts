import { request } from './client';
import type { CompletedItem } from '@/domain/types';
import type { CompletedOptions, CompletedScope } from './completed';

/* The part of the history read only by Insights and the yearly recap, in its own chunk (#370). */

const PAGE_LIMIT = 200;

/** An entry of the older `/tasks/completed`, which does list each occurrence. */
interface CompletionEntry {
  id: string;
  task_id: string;
  user_id: string;
  project_id: string;
  section_id: string | null;
  content: string;
  completed_at: string;
  note_count?: number;
  item_object?: (Partial<CompletedItem> & { due?: { is_recurring?: boolean } | null; parent_id?: string | null }) | null;
}

/**
 * The completions of recurring tasks in one window (#331).
 *
 * `/tasks/completed/by_completion_date` has none of them, and the activity log
 * lists a reopened task twice; `/tasks/completed` lists each occurrence once
 * and a task completed, reopened and completed again once, as Todoist counts
 * them (measured on a test account). It has no cursor: it pages by offset, and
 * a page can hold fewer entries than asked while more follow, so the walk ends
 * on an empty page. `annotate_items` brings the task's priority, labels and
 * duration, which the history is read with.
 */
async function fetchRecurringWindow(
  since: Date,
  until: Date,
  signal?: AbortSignal,
  scope: CompletedScope = {},
  everyCompletion = false,
): Promise<CompletedItem[]> {
  const out: CompletedItem[] = [];
  for (let offset = 0; ; offset += PAGE_LIMIT) {
    // A user-requested annual recap must not launch an unlimited scan.
    if (offset >= PAGE_LIMIT * (everyCompletion ? 50 : 1000)) throw new Error('Pagination limit exceeded');
    const page = await request<{ items?: CompletionEntry[] }>('/tasks/completed', {
      query: {
        since: since.toISOString(),
        until: until.toISOString(),
        limit: PAGE_LIMIT,
        offset,
        annotate_items: 'true',
        ...scope,
      },
      signal,
    });
    const entries = page.items ?? [];
    if (entries.length === 0) return out;
    /* No entry of the page carries the task: the details were not sent at
       all, and what is recurring cannot be told. One entry without them is a
       task deleted since, and is still a completion. */
    if (everyCompletion && entries.every((entry) => entry.item_object === undefined)) throw new Error('Recurring completion history is missing task details');
    for (const entry of entries) {
      const task = entry.item_object;
      const recurring = !!task?.due?.is_recurring;
      /* The recap counts every completion: the occurrences of a task that is
         no longer recurring, and those of a deleted task, are not in the newer
         endpoint either. They are marked, so `fetchCompleted` can drop the
         ones the newer endpoint already has under another instant. */
      if (!recurring && !everyCompletion) continue;
      out.push({
        id: entry.task_id,
        task_id: entry.task_id,
        user_id: entry.user_id,
        project_id: entry.project_id,
        section_id: entry.section_id,
        content: entry.content,
        completed_at: entry.completed_at,
        completed_by_uid: entry.user_id,
        is_recurring: recurring,
        ...(recurring ? {} : { history_only: true }),
        added_at: task?.added_at,
        note_count: entry.note_count,
        labels: task?.labels,
        duration: task?.duration,
        priority: task?.priority,
        responsible_uid: task?.responsible_uid,
      });
    }
  }
}

/** The same completion to the second, whichever endpoint reported it. */
const instant = (at: string) => { const t = Date.parse(at); return Number.isFinite(t) ? Math.floor(t / 1000) : at; };
const completionKey = (item: CompletedItem) => `${item.task_id ?? item.id}:${instant(item.completed_at)}`;

/** Adds the older endpoint's completions of one window to the newer endpoint's. */
export async function withRecurring(
  main: CompletedItem[], since: Date, until: Date, signal: AbortSignal | undefined, scope: CompletedScope, options: CompletedOptions, step?: () => void,
): Promise<CompletedItem[]> {
  /* Do not interpret a failure of the older endpoint as a rejected window:
     retrying it on smaller ranges can multiply requests without fixing it. */
  const extra = await fetchRecurringWindow(since, until, signal, scope, options.requireRecurring).catch((error: unknown) => {
    if (signal?.aborted || options.requireRecurring) throw error;
    return [] as CompletedItem[];
  });
  step?.();
  const known = new Set(main.map(completionKey));
  return [...main, ...extra.filter((item) => !known.has(completionKey(item)))];
}

/**
 * A one-off task completed, reopened and completed again is one completion
 * for Todoist, which the newer endpoint lists at its last instant. The older
 * one may keep the first instant too: an entry of a task that is not
 * recurring counts only when the newer endpoint has no completion of that
 * task in the whole period, as for a task that is no longer recurring or has
 * been deleted.
 */
export function withoutReopened(items: CompletedItem[]): CompletedItem[] {
  const listed = new Set(items.filter((item) => !item.history_only && !item.is_recurring).map((item) => item.task_id ?? item.id));
  return items.filter((item) => !item.history_only || !listed.has(item.task_id ?? item.id));
}
