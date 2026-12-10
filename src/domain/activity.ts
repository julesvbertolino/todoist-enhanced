/**
 * The activity log, as Todoist reports it (#440).
 *
 * Pure: no network and no React, so the same events can be read by every
 * design of the log and by the tests.
 */

export type ActivityObjectType = 'task' | 'comment' | 'project';
export type ActivityKind =
  | 'added' | 'updated' | 'deleted' | 'completed' | 'uncompleted'
  | 'archived' | 'unarchived' | 'shared' | 'left' | 'moved';

/** The event types the log has words for; anything else Todoist adds later reads as a plain edit. */
export const KNOWN_KINDS: readonly string[] = [
  'added', 'updated', 'deleted', 'completed', 'uncompleted', 'archived', 'unarchived', 'shared', 'left', 'moved',
];

/** What `GET /api/v1/activities` returns for each event. `extra_data` is free-form on Todoist's side. */
export interface ActivityEvent {
  id: string;
  object_type: ActivityObjectType;
  object_id: string;
  event_type: ActivityKind;
  event_date: string;
  parent_project_id?: string | null;
  parent_item_id?: string | null;
  initiator_id?: string | null;
  extra_data?: Record<string, unknown> | null;
}

/** What a person can narrow the log by. Every field maps to a query parameter, so Todoist does the filtering. */
export interface ActivityQuery {
  objectType?: ActivityObjectType;
  objectId?: string;
  parentProjectId?: string;
  parentItemId?: string;
  eventType?: ActivityKind;
  initiatorId?: string;
  /** ISO instant; the log starts here. */
  since?: string;
}

/** The filter the toolbar offers for "what happened". */
export type KindFilter = 'all' | 'added' | 'updated' | 'completed' | 'uncompleted' | 'moved' | 'deleted' | 'comment';
export const KIND_FILTERS: KindFilter[] = ['all', 'added', 'updated', 'completed', 'uncompleted', 'moved', 'deleted', 'comment'];

export type Period = '7d' | '30d' | 'all';
export const PERIODS: Period[] = ['7d', '30d', 'all'];

/**
 * `project` is read by Todoist. `workspace` and `tag` are not something the
 * activity API can filter on, so they narrow what is already loaded: they never
 * cost a request (see `matchesPlace`).
 */
export interface ActivityFilters {
  kind: KindFilter; person: string | null; period: Period;
  project: string | null; workspace: string | null; tag: string | null;
}
export const NO_FILTERS: ActivityFilters = { kind: 'all', person: null, period: '30d', project: null, workspace: null, tag: null };
/** The "workspace" choice for projects that belong to no workspace. */
export const PERSONAL_WORKSPACE = '__personal';

/** Whether any filter other than the default period is set. */
export const isFiltered = (f: ActivityFilters): boolean =>
  f.kind !== 'all' || f.person !== null || f.period !== NO_FILTERS.period || f.project !== null || f.workspace !== null || f.tag !== null;

export interface PlaceLookup {
  /** The workspace a project belongs to, or null for a personal project. */
  workspaceOf: (projectId: string) => string | null;
  /** The tags a task has now, or null when the task is gone or unknown. */
  labelsOf: (taskId: string) => string[] | null;
}

/** The task an event is about, when it is about one: a task's own events and its comments'. */
const taskOf = (event: ActivityEvent): string | null =>
  event.object_type === 'task' ? event.object_id : event.object_type === 'comment' ? event.parent_item_id ?? null : null;

/**
 * The part of the workspace and tag filters Todoist cannot do. A tag is the
 * task's tag today (the log does not record tags), so a deleted task matches no tag.
 */
export function matchesPlace(event: ActivityEvent, filters: ActivityFilters, lookup: PlaceLookup): boolean {
  if (filters.workspace) {
    const projectId = event.parent_project_id ?? (event.object_type === 'project' ? event.object_id : null);
    const workspace = projectId ? lookup.workspaceOf(projectId) : null;
    if ((workspace ?? PERSONAL_WORKSPACE) !== filters.workspace) return false;
  }
  if (filters.tag) {
    const task = taskOf(event);
    const labels = task ? lookup.labelsOf(task) : null;
    if (!labels?.includes(filters.tag)) return false;
  }
  return true;
}

/** The scope's query plus what the toolbar narrowed, in the terms of the API. */
export function queryFor(scope: ActivityQuery, filters: ActivityFilters, now = Date.now()): ActivityQuery {
  const query: ActivityQuery = { ...scope };
  if (filters.kind === 'comment') {
    query.objectType = 'comment';
    // A task's comments are events of their own, tied to it by `parent_item_id`; the task's id is not theirs.
    if (scope.objectType === 'task' && scope.objectId) { delete query.objectId; query.parentItemId = scope.objectId; }
  }
  else if (filters.kind !== 'all') query.eventType = filters.kind;
  if (filters.project && !scope.parentProjectId) query.parentProjectId = filters.project;
  if (filters.person) query.initiatorId = filters.person;
  if (filters.period !== 'all') {
    const days = filters.period === '7d' ? 7 : 30;
    // Rounded to the hour so a re-render never changes the key of a request.
    const hour = 3_600_000;
    query.since = new Date(Math.floor((now - days * 86_400_000) / hour) * hour).toISOString();
  }
  return query;
}

/** Todoist's older vocabulary (item, note) read as the newer one (task, comment). */
export function normalise(raw: ActivityEvent): ActivityEvent {
  const type = String(raw.object_type);
  return { ...raw, object_type: type === 'item' ? 'task' : type === 'note' ? 'comment' : (type as ActivityObjectType) };
}

/** A page's events added to those already shown, each event once. */
export function mergePages(shown: ActivityEvent[], next: ActivityEvent[]): ActivityEvent[] {
  const seen = new Set(shown.map((event) => event.id));
  return [...shown, ...next.filter((event) => !seen.has(event.id))];
}

export interface ActivityChange {
  field: 'content' | 'due' | 'assignee' | 'description' | 'priority' | 'project' | 'section';
  from: string | null;
  to: string | null;
  /** For an assignee change: who it was and who it is, so the log can draw their photos. */
  fromId?: string | null;
  toId?: string | null;
}

/** A title can be a Markdown link; the log shows its words, not its address. Numbers (a priority) read as text. */
const text = (value: unknown): string | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return typeof value === 'string' && value.trim() ? value.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') : null;
};

/** Todoist's priority is 1 (normal) to 4 (urgent); people know it as P4 to P1. */
export const priorityLabel = (value: string): string => (/^[1-4]$/.test(value) ? `P${5 - Number(value)}` : value);

/** A long value (a description) is cut to a line, so a change stays one glance. */
export function clip(value: string, max = 80): string {
  const line = value.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** How the log names what an id points to; each is optional and falls back to the id's absence. */
export interface ChangeLookup {
  person: (id: string) => string;
  project?: (id: string) => string | null;
  section?: (id: string) => string | null;
}

/**
 * What an "updated" or "moved" event changed, when `extra_data` says. Todoist
 * sends the new value next to the old one (`content` and `last_content`, and
 * so on); an event with neither is shown as a plain update.
 */
export function changesOf(event: ActivityEvent, lookup: ChangeLookup | ((id: string) => string)): ActivityChange[] {
  const find: ChangeLookup = typeof lookup === 'function' ? { person: lookup } : lookup;
  const data = event.extra_data ?? {};
  const out: ActivityChange[] = [];
  const pair = (field: ActivityChange['field'], now: string | null, before: string | null) => {
    if (now !== before && (now || before)) out.push({ field, from: before, to: now });
  };
  const named = (id: string | null, by?: (id: string) => string | null) => (id ? by?.(id) ?? null : null);
  if ('last_content' in data) pair('content', text(data.content), text(data.last_content));
  if ('last_due_date' in data) pair('due', text(data.due_date), text(data.last_due_date));
  if ('last_responsible_uid' in data) {
    const now = text(data.responsible_uid); const before = text(data.last_responsible_uid);
    pair('assignee', now ? find.person(now) : null, before ? find.person(before) : null);
    const change = out[out.length - 1];
    if (change?.field === 'assignee') { change.fromId = before; change.toId = now; }
  }
  if ('last_description' in data) pair('description', text(data.description), text(data.last_description));
  if ('last_priority' in data) {
    const now = text(data.priority); const before = text(data.last_priority);
    pair('priority', now ? priorityLabel(now) : null, before ? priorityLabel(before) : null);
  }
  // A move shows only the places it can name; an id it cannot resolve is not shown as a code.
  if ('last_project_id' in data) {
    const now = named(text(data.project_id), find.project); const before = named(text(data.last_project_id), find.project);
    if (now || before) pair('project', now, before);
  }
  if ('last_section_id' in data) {
    const now = named(text(data.section_id), find.section); const before = named(text(data.last_section_id), find.section);
    if (now || before) pair('section', now, before);
  }
  return out;
}

/**
 * The app an action came from ("Claude", "Todoist Automations", "Todoist
 * v26.12.8 (iOS 27.3.0)"), as Todoist writes it in `extra_data.client`.
 */
export function viaOf(event: ActivityEvent): string | null {
  const client = event.extra_data?.client;
  return typeof client === 'string' && client.trim() ? client.trim() : null;
}

/**
 * A client string short enough for a line. "Todoist v26.12.8 (iOS 27.3.0)"
 * becomes "Todoist iOS"; the whole string stays available for a tooltip.
 */
export function viaDisplay(raw: string): { label: string; full: string } {
  const full = raw.trim();
  const match = /^(.+?)\s+v?\d[\w.+-]*\s*\(([^)]*)\)$/.exec(full);
  if (match) {
    const platform = match[2].replace(/\s*v?\d[\w.+-]*$/, '').trim();
    return { label: platform ? `${match[1]} ${platform}` : match[1], full };
  }
  const versioned = /^(.+?)\s+v?\d+(?:\.\d+)+[\w.+-]*$/.exec(full);
  return { label: versioned ? versioned[1] : full, full };
}

/** The event's own name for its subject: a task's title, a comment's start, a project's name. */
export function subjectOf(event: ActivityEvent): string | null {
  const data = event.extra_data ?? {};
  return text(data.content) ?? text(data.name) ?? text(data.last_content) ?? null;
}

/** "2026-12-10", in the local zone: the day a person would say it happened. */
export function dayKey(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export interface DayGroup { day: string; events: ActivityEvent[] }

/** Events as they come (newest first), cut into days. */
export function groupByDay(events: ActivityEvent[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const event of events) {
    const day = dayKey(event.event_date);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.events.push(event);
    else groups.push({ day, events: [event] });
  }
  return groups;
}

export interface ObjectGroup { key: string; object_id: string; object_type: ActivityObjectType; events: ActivityEvent[] }

/** Inside one day, one person's events on the same task side by side: "four changes to one task" reads as one thing, and a card has one author. */
export function groupByObject(events: ActivityEvent[]): ObjectGroup[] {
  const order: string[] = [];
  const map = new Map<string, ObjectGroup>();
  for (const event of events) {
    const task = event.object_type === 'comment' && event.parent_item_id ? event.parent_item_id : event.object_id;
    const type: ActivityObjectType = event.object_type === 'comment' ? 'task' : event.object_type;
    const key = `${type}:${task}:${event.initiator_id ?? ''}`;
    let group = map.get(key);
    if (!group) { group = { key, object_id: task, object_type: type, events: [] }; map.set(key, group); order.push(key); }
    group.events.push(event);
  }
  return order.map((key) => map.get(key)!);
}
