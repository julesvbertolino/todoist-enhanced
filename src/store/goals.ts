import { command, newUuid, type Command } from '@/api/commands';
import { fetchCompleted } from '@/api/completed';
import { isTemporaryId } from '@/api/links';
import { fetchCompletionCounts } from '@/api/workspaces';
import * as idb from '@/db/idb';
import {
  achievedContent, GOAL_BUDGET, goalContent, MAX_ACHIEVED, progressOf, readGoals, settleTasks, withLink, withTask, type Goal, type GoalBook,
} from '@/domain/goals';
import type { CompletedItem, Item, Note, Snapshot } from '@/domain/types';
import { useStore } from './store';

let cached: { notes: Snapshot['notes']; user: Snapshot['user']; book: GoalBook } | null = null;
/** The goals of the snapshot, parsed once per change of its comments. */
export function goalBook(snapshot: Snapshot): GoalBook {
  if (cached?.notes !== snapshot.notes || cached.user !== snapshot.user) {
    cached = { notes: snapshot.notes, user: snapshot.user, book: readGoals(snapshot) };
  }
  return cached.book;
}
export const useGoalBook = (): GoalBook => useStore((state) => goalBook(state.snapshot));

export type Saved = 'ok' | 'full' | 'refused';

/** One comment changed, added or removed, on screen at once and in the outbox like any other change. */
async function send(commands: Command[], notes: Record<string, string | null>) {
  if (!commands.length) return;
  await useStore.getState().apply(commands, (snapshot) => {
    const next = { ...snapshot.notes };
    for (const [id, content] of Object.entries(notes)) {
      if (content === null) delete next[id];
      else {
        next[id] = next[id] ? { ...next[id], content } : {
          id, item_id: null, project_id: snapshot.user!.inbox_project_id, content,
          posted_at: new Date().toISOString(), posted_uid: snapshot.user!.id, is_deleted: false, file_attachment: null,
        } as Note;
      }
    }
    return { ...snapshot, notes: next };
  });
}
function put(id: string | undefined, content: string): { command: Command; id: string } {
  if (id) return { id, command: command('note_update', { id, content }) };
  const temp = newUuid();
  const inbox = useStore.getState().snapshot.user!.inbox_project_id;
  return { id: temp, command: { type: 'note_add', uuid: newUuid(), temp_id: temp, args: { project_id: inbox, content } } };
}
const realKeys = (sources: string[]) => {
  const { resolvedIds } = useStore.getState();
  return sources.map((key) => key.slice(0, 2) + (resolvedIds[key.slice(2)] ?? key.slice(2)));
};

/** Writes the goals that differ from the account's, all in one request. */
export async function saveGoals(goals: Goal[]): Promise<Saved> {
  const { snapshot } = useStore.getState();
  if (!snapshot.user?.inbox_project_id) return 'refused';
  const book = goalBook(snapshot);
  const now = Date.now();
  const commands: Command[] = [];
  const notes: Record<string, string> = {};
  for (const goal of goals) {
    if (goal.state === 'achieved') continue;
    const before = book.goals.find((other) => other.id === goal.id);
    const next = { ...goal, sources: realKeys(goal.sources) };
    if (before && goalContent(before) === goalContent({ ...next, at: before.at })) continue;
    const content = goalContent({ ...next, at: Math.max(now, (before?.at ?? 0) + 1) });
    if (content.length > GOAL_BUDGET) return 'full';
    const written = put(book.noteOf[goal.id], content);
    commands.push(written.command);
    notes[written.id] = content;
  }
  await send(commands, notes);
  /* Todoist refused it if it is neither on screen nor waiting to go. */
  const after = goalBook(useStore.getState().snapshot);
  return goals.every((goal) => goal.state === 'achieved' || after.goals.some((other) => other.id === goal.id)) ? 'ok' : 'refused';
}

/** Something created offline has a temporary id until it is sent; its goal then learns the real one. */
useStore.subscribe((state, before) => {
  if (state.resolvedIds === before.resolvedIds || state.demo) return;
  const { goals } = goalBook(state.snapshot);
  const touched = goals.filter((goal) => goal.state !== 'achieved' && goal.sources.some((key) => isTemporaryId(key.slice(2)) && state.resolvedIds[key.slice(2)]));
  if (touched.length) queueMicrotask(() => void saveGoals(touched));
});

const current = () => goalBook(useStore.getState().snapshot).goals;
export const attachTask = (task: Pick<Item, 'id' | 'project_id' | 'section_id'>, goalId: string | null) =>
  saveGoals(withTask(task, goalId, current()));
export const linkSource = (key: string, goalId: string | null) => saveGoals(withLink(key, goalId, current()));

/** What the achieved comment says once `goals` are its goals. Null when it cannot take them. */
function archiveWith(book: GoalBook, goals: Goal[]) {
  if (book.locked) return null;
  const content = achievedContent(goals);
  return content.length > GOAL_BUDGET ? null : { ...put(book.archives[0], content), content };
}
const quiet = async () => useStore.getState().demo || (await idb.readQueue()).length === 0;

/**
 * Removes the copies a move between comments leaves behind.
 *
 * A goal is always written to its new place first. Only once Todoist has it —
 * nothing waiting in the outbox, and the later copy in the snapshot — is the
 * old one removed, so a lost connection leaves two copies and never none.
 */
export async function tidyGoals(): Promise<void> {
  if (!await quiet()) return;
  const book = goalBook(useStore.getState().snapshot);
  const commands: Command[] = [];
  const notes: Record<string, string | null> = {};
  for (const id of book.stale) { commands.push(command('note_delete', { id })); notes[id] = null; }
  const kept = book.goals.filter((goal) => goal.state === 'achieved');
  if (!book.locked && book.archives.length && (book.archives.length > 1 || kept.length !== book.archived.length)) {
    if (book.archives.length === 1) {
      const archive = archiveWith(book, kept);
      if (archive) { commands.push(archive.command); notes[archive.id] = archive.content; }
    } else {
      /* Two devices wrote one each: the union first, the extra copy on the next pass. */
      const content = achievedContent(kept);
      const first = useStore.getState().snapshot.notes[book.archives[0]];
      if (content.length <= GOAL_BUDGET && first?.content !== content) {
        commands.push(command('note_update', { id: first.id, content })); notes[first.id] = content;
      } else if (first?.content === content) {
        for (const id of book.archives.slice(1)) { commands.push(command('note_delete', { id })); notes[id] = null; }
      }
    }
  }
  await send(commands, notes);
}

export async function achieveGoal(goal: Goal, now = new Date()): Promise<Saved> {
  const store = useStore.getState();
  // Another device may have achieved one since: its line must not be lost.
  if (!store.demo && navigator.onLine) await store.refresh();
  const { snapshot, demo } = useStore.getState();
  const book = goalBook(snapshot);
  const achieved = book.goals.filter((other) => other.state === 'achieved' && other.id !== goal.id);
  if (achieved.length >= MAX_ACHIEVED) return 'full';
  const { done, total } = progressOf(goal, book.goals, snapshot, { now, demo });
  const archive = archiveWith(book, [...achieved, {
    ...goal, state: 'achieved', at: Math.max(now.getTime(), goal.at + 1), done, total,
    achieved: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    // Picked tasks are mostly done, and are what weighs: only places are kept.
    sources: goal.sources.filter((key) => key[0] === 'p' || key[0] === 's'),
  }]);
  if (!archive) return book.locked ? 'refused' : 'full';
  await send([archive.command], { [archive.id]: archive.content });
  if (goalBook(useStore.getState().snapshot).goals.find((other) => other.id === goal.id)?.state !== 'achieved') return 'refused';
  await tidyGoals();
  return 'ok';
}

export async function reopenGoal(goal: Goal): Promise<Saved> {
  const goals = current();
  const free = goal.sources.filter((key) => !goals.some((other) => other.state !== 'achieved' && other.id !== goal.id && other.sources.includes(key)));
  const { achieved: _day, done: _done, total: _total, ...rest } = goal;
  const result = await saveGoals([{ ...rest, state: 'active', sources: free }]);
  if (result === 'ok') await tidyGoals();
  return result;
}

export async function deleteGoal(goal: Goal): Promise<void> {
  const book = goalBook(useStore.getState().snapshot);
  if (goal.state !== 'achieved') {
    const id = book.noteOf[goal.id];
    if (id) await send([command('note_delete', { id })], { [id]: null });
    return;
  }
  const archive = archiveWith(book, book.goals.filter((other) => other.state === 'achieved' && other.id !== goal.id));
  if (archive) await send([archive.command], { [archive.id]: archive.content });
}

const KEEP_MS = 10 * 60_000;
let history: { key: string; at: number; read: Promise<CompletedItem[]> } | null = null;
let countsAsked: string | null = null;
export function resetGoalReads() { history = null; countsAsked = null; }

/**
 * The only requests the Goals page makes on its own (AGENTS.md).
 *
 * One read of recent completions, kept ten minutes whatever is opened and
 * closed: two weeks for the status, twelve when a linked task is missing from
 * the snapshot. And, once per session on a snapshot saved before section counts
 * were kept, those counts. A failure is not retried before the ten minutes.
 */
export async function readGoalHistory(now = new Date()): Promise<CompletedItem[]> {
  const { snapshot, demo, connected } = useStore.getState();
  const goals = current().filter((goal) => goal.state !== 'achieved');
  const owner = snapshot.user?.id;
  if (demo || !connected || !owner || !goals.length) return [];
  if (!snapshot.completedSectionCounts && countsAsked !== owner) {
    countsAsked = owner;
    void fetchCompletionCounts().then(({ projects, sections }) => {
      const state = useStore.getState();
      if (state.snapshot.user?.id === owner && !state.demo) {
        useStore.setState({ snapshot: { ...state.snapshot, completedProjectCounts: projects, completedSectionCounts: sections } });
      }
    }).catch(() => undefined);
  }
  const missing = goals.some((goal) => goal.sources.some((key) => key[0] === 't' && !snapshot.items[key.slice(2)]));
  const days = missing ? 84 : 14;
  const key = `${owner}:${days}`;
  if (history?.key !== key || now.getTime() - history.at > KEEP_MS) {
    history = { key, at: now.getTime(), read: fetchCompleted(new Date(now.getTime() - days * 86_400_000), now).catch(() => []) };
  }
  return history.read;
}

/** Remembers linked tasks completed since; writes only the goals this changes. */
export async function settleGoals(done: CompletedItem[]): Promise<void> {
  const { snapshot, demo } = useStore.getState();
  if (demo) return;
  const settled = current().filter((goal) => goal.state !== 'achieved')
    .map((goal) => ({ goal, next: settleTasks(goal, snapshot, done) }))
    .filter(({ goal, next }) => next !== goal).map(({ next }) => next);
  if (settled.length) await saveGoals(settled);
}
