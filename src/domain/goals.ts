import { isWithinInterval } from 'date-fns';
import { dueDate, weekBounds } from './dates';
import { isUncompletable, type Item, type Note, type Snapshot } from './types';

/**
 * Goals: projects, sections and picked tasks counted together (#539).
 *
 * Each open goal is one comment on the Inbox, so two devices editing two goals
 * never overwrite each other. The achieved ones share a single comment, reduced
 * to a name, a date and a score that no longer moves.
 */
export const GOAL_MARKER = 'Enhanced for Todoist · goal (edited by the app, please leave as is)';
export const ACHIEVED_MARKER = 'Enhanced for Todoist · achieved goals (edited by the app, please leave as is)';
/** Todoist takes 15,000 characters per comment; the settings comment keeps the same margin. */
export const GOAL_BUDGET = 13_000;
export const MAX_ACTIVE = 5;
export const MAX_OPEN = 10;
export const MAX_ACHIEVED = 30;

export interface Goal {
  id: string;
  name: string;
  /** Shown only: nothing is calculated from it. */
  date: string;
  state: 'active' | 'paused' | 'achieved';
  /**
   * What it counts, as `kind:id`: `p` a project, `s` a section, `t` a task,
   * `d` a linked task known to be completed, `x` a task of a linked project
   * or section left out on purpose.
   */
  sources: string[];
  created: number;
  /** When it was last written: the later copy of a goal wins. */
  at: number;
  /** Set when it was achieved, with the score of that day. */
  achieved?: string;
  done?: number;
  total?: number;
}
export type GoalStatus = 'paused' | 'achieved' | 'finished' | 'track' | 'attention';
type Placed = Pick<Item, 'id' | 'project_id' | 'section_id'>;

const write = (marker: string, value: object) => `${marker}\n\n${JSON.stringify({ v: 1, ...value })}`;
export const goalContent = (goal: Goal) => write(GOAL_MARKER, { ...goal, sources: goal.sources.join(' ') });
export const achievedContent = (goals: Goal[]) => write(ACHIEVED_MARKER, {
  goals: goals.map((goal) => ({ ...goal, sources: goal.sources.join(' ') })),
});

const text = (value: unknown) => typeof value === 'string' ? value : '';
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : 0;
function readGoal(value: unknown): Goal | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (!text(raw.id) || !text(raw.name)) return null;
  return {
    id: text(raw.id), name: text(raw.name), date: text(raw.date),
    state: raw.state === 'paused' || raw.state === 'achieved' ? raw.state : 'active',
    sources: [...new Set(text(raw.sources).split(' ').filter((key) => /^[pstdx]:./.test(key)))],
    created: number(raw.created), at: number(raw.at),
    ...(raw.state === 'achieved' ? { achieved: text(raw.achieved), done: number(raw.done), total: number(raw.total) } : {}),
  };
}
function parse(note: Note, marker: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(note.content.slice(marker.length));
    return value?.v === 1 ? value : null;
  } catch { return null; }
}

export const isGoalNote = (note: Pick<Note, 'content'>) =>
  note.content.startsWith(GOAL_MARKER) || note.content.startsWith(ACHIEVED_MARKER);

export interface GoalBook {
  goals: Goal[];
  /** The comment each open goal is kept in. */
  noteOf: Record<string, string>;
  /** Comments of achieved goals; more than one only after two devices wrote at once. */
  archives: string[];
  /** Everything in those comments, stale copies included. */
  archived: Goal[];
  /** Comments whose goal has a later copy elsewhere. */
  stale: string[];
  /** The achieved comment came from a newer version, or was edited by hand: it is never rewritten. */
  locked: boolean;
}

export function readGoals(snapshot: Pick<Snapshot, 'notes' | 'user'>): GoalBook {
  const inbox = snapshot.user?.inbox_project_id;
  const book: GoalBook = { goals: [], noteOf: {}, archives: [], archived: [], stale: [], locked: false };
  const latest = new Map<string, Goal>();
  const notes = Object.values(snapshot.notes)
    .filter((note) => inbox && note.project_id === inbox && !note.item_id && !note.is_deleted && isGoalNote(note))
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const note of notes) {
    if (!note.content.startsWith(ACHIEVED_MARKER)) continue;
    const list = parse(note, ACHIEVED_MARKER)?.goals;
    if (!Array.isArray(list)) { book.locked = true; continue; }
    book.archives.push(note.id);
    for (const goal of list.map(readGoal)) {
      if (!goal) continue;
      const held = latest.get(goal.id);
      if (!held || goal.at > held.at) latest.set(goal.id, goal);
    }
  }
  book.archived = [...latest.values()];
  for (const note of notes) {
    if (!note.content.startsWith(GOAL_MARKER)) continue;
    const goal = readGoal(parse(note, GOAL_MARKER));
    if (!goal || goal.state === 'achieved') continue;
    const held = latest.get(goal.id);
    if (held && held.at >= goal.at) { book.stale.push(note.id); continue; }
    if (book.noteOf[goal.id]) book.stale.push(book.noteOf[goal.id]);
    latest.set(goal.id, goal);
    book.noteOf[goal.id] = note.id;
  }
  book.goals = [...latest.values()].sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
  return book;
}

const open = (goal: Goal) => goal.state !== 'achieved';

/** The one goal a task counts in: its own link first, then its section's, then its project's. */
export function goalOf(task: Placed, goals: Goal[]): Goal | undefined {
  const live = goals.filter(open);
  const has = (key: string) => live.find((goal) => goal.sources.includes(key));
  const own = has(`t:${task.id}`) ?? has(`d:${task.id}`);
  if (own) return own;
  const placed = (task.section_id ? has(`s:${task.section_id}`) : undefined) ?? has(`p:${task.project_id}`);
  return placed?.sources.includes(`x:${task.id}`) ? undefined : placed;
}

/** A goal put in the list; what it links to leaves the goal that had it. */
export function withGoal(goal: Goal, goals: Goal[]): Goal[] {
  const taken = new Set(goal.sources.filter((key) => key[0] !== 'x'));
  return [...goals.filter((other) => other.id !== goal.id).map((other) => {
    if (!open(other) || !other.sources.some((key) => taken.has(key))) return other;
    return { ...other, sources: other.sources.filter((key) => !taken.has(key)) };
  }), goal];
}

/** A task moved to a goal, or to none, over what its project or section says. */
export function withTask(task: Placed, goalId: string | null, goals: Goal[]): Goal[] {
  const keys = [`t:${task.id}`, `d:${task.id}`, `x:${task.id}`];
  const cleared = goals.map((goal) => open(goal) && goal.sources.some((key) => keys.includes(key))
    ? { ...goal, sources: goal.sources.filter((key) => !keys.includes(key)) } : goal);
  const inherited = goalOf(task, cleared);
  if ((inherited?.id ?? null) === goalId) return cleared;
  const target = goalId ?? inherited?.id;
  return cleared.map((goal) => goal.id === target
    ? { ...goal, sources: [...goal.sources, `${goalId ? 't' : 'x'}:${task.id}`] } : goal);
}

export const withLink = (key: string, goalId: string | null, goals: Goal[]): Goal[] => goals.map((goal) => {
  const linked = goal.sources.includes(key);
  if (!open(goal) || linked === (goal.id === goalId)) return goal;
  return { ...goal, sources: linked ? goal.sources.filter((other) => other !== key) : [...goal.sources, key] };
});

/** Whether a task can be picked for a goal, subtasks included. A recurring one never ends. */
export const counts = (item: Item) => !item.is_deleted && !item.due?.is_recurring && !isUncompletable(item);

/** Whether a task above this one is picked itself, which makes this one a step of it. */
function underPicked(item: Placed & Partial<Item>, goal: Goal, items: Snapshot['items']): boolean {
  const parent = item.parent_id ? items[item.parent_id] : undefined;
  return !!parent && (goal.sources.includes(`t:${parent.id}`) || goal.sources.includes(`d:${parent.id}`) || underPicked(parent, goal, items));
}

/**
 * A subtask is a step of its parent, and is not in Todoist's own completed
 * counts either: it counts only when it was picked itself, where neither its
 * place nor a task above it already counts.
 */
const countsIn = (item: Item, goal: Goal, items: Snapshot['items']) => counts(item) && (!item.parent_id
  || (goal.sources.includes(`t:${item.id}`) && !goal.sources.includes(`p:${item.project_id}`)
    && !goal.sources.includes(`s:${item.section_id}`) && !underPicked(item, goal, items)));

/**
 * How many tasks Todoist says are completed where a goal looks.
 *
 * The sync gives one count per project and one per section. The project's own
 * is read as the tasks outside any section, as Todoist counts subtasks apart
 * from their parent; the sections are added to it. This is the only place that
 * depends on that reading.
 */
function completedIn(goal: Goal, goals: Goal[], snapshot: Snapshot): number {
  const elsewhere = new Set(goals.filter((other) => open(other) && other.id !== goal.id).flatMap((other) => other.sources));
  const sections = new Set(goal.sources.filter((key) => key[0] === 's').map((key) => key.slice(2)));
  let done = 0;
  for (const key of goal.sources) {
    if (key[0] !== 'p') continue;
    const project = key.slice(2);
    done += snapshot.completedProjectCounts?.[project] ?? 0;
    for (const section of Object.values(snapshot.sections)) {
      if (section.project_id === project && !elsewhere.has(`s:${section.id}`)) sections.add(section.id);
    }
  }
  for (const section of sections) done += snapshot.completedSectionCounts?.[section] ?? 0;
  return done;
}

/** `recurring`: shown in the goal, never in its score, as they are never finished. */
export interface Progress { open: Item[]; recurring: Item[]; done: number; total: number; status: GoalStatus }

/** `recent`: what was completed in the last two weeks, when it has been read. */
export function progressOf(goal: Goal, goals: Goal[], snapshot: Snapshot, options: { now: Date; demo?: boolean; recent?: Placed[] }): Progress {
  if (goal.state === 'achieved') return { open: [], recurring: [], done: goal.done ?? 0, total: goal.total ?? 0, status: 'achieved' };
  const mine = Object.values(snapshot.items).filter((item) => countsIn(item, goal, snapshot.items) && goalOf(item, goals)?.id === goal.id);
  const left = mine.filter((item) => !item.checked);
  const recurring = Object.values(snapshot.items).filter((item) => item.due?.is_recurring && !item.checked && !item.is_deleted && !item.parent_id
    && goalOf(item, goals)?.id === goal.id);
  const linked = goal.sources.filter((key) => {
    if (key[0] !== 't' && key[0] !== 'd') return false;
    const item = snapshot.items[key.slice(2)];
    if (!item) return key[0] === 'd';
    // One that sits in a linked project or section is already in Todoist's count.
    return countsIn(item, goal, snapshot.items) && item.checked && !options.demo
      && !goal.sources.includes(`p:${item.project_id}`) && !goal.sources.includes(`s:${item.section_id}`);
  }).length;
  const ticked = mine.filter((item) => item.checked);
  const done = completedIn(goal, goals, snapshot) + linked + (options.demo ? ticked.length : 0);
  const total = done + left.length;
  const week = weekBounds(options.now, snapshot.user?.start_day ?? 1);
  const since = options.now.getTime() - 14 * 86_400_000;
  const moving = left.some((item) => { const day = dueDate(item); return day !== null && isWithinInterval(day, week); })
    || ticked.some((item) => !item.completed_at || Date.parse(item.completed_at) >= since)
    || (options.recent ?? []).some((item) => goalOf(item, goals)?.id === goal.id);
  return {
    open: left, recurring, done, total,
    status: goal.state === 'paused' ? 'paused' : total > 0 && left.length === 0 ? 'finished' : moving ? 'track' : 'attention',
  };
}

/**
 * Linked tasks now known to be completed, remembered as such: a completed task
 * leaves the sync at the next full read, and would leave the score with it. One
 * already in Todoist's count of a linked project or section is let go. Each
 * link changes once at most, so this cannot write in a loop.
 */
export function settleTasks(goal: Goal, snapshot: Pick<Snapshot, 'items'>, history: Placed[] = []): Goal {
  const past = new Map(history.map((item) => [item.id, item]));
  let changed = false;
  const sources = goal.sources.flatMap((key) => {
    if (key[0] !== 't') return [key];
    const id = key.slice(2);
    const item = snapshot.items[id];
    if (item && !item.checked) return [key];
    const done = item ?? past.get(id);
    if (!done) return [key];
    changed = true;
    return underPicked(done, goal, snapshot.items) || goal.sources.includes(`p:${done.project_id}`) || goal.sources.includes(`s:${done.section_id}`) ? [] : [`d:${id}`];
  });
  return changed ? { ...goal, sources } : goal;
}
