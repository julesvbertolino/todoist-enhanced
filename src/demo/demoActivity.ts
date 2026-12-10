import type { Snapshot } from '@/domain/types';
import type { ActivityEvent, ActivityKind, ActivityQuery } from '@/domain/activity';

/**
 * A believable activity log for the demo account (#440).
 *
 * Built from the demo's own tasks, projects and people, newest first, so every
 * design of the log is shown with something to read. Deterministic: the same
 * demo always has the same history.
 */

const DAY = 86_400_000;
const MIN = 60_000;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function random(seed: number): () => number {
  let a = seed;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** What the title could have been before it was reworded: the same, a little shorter. */
function earlierTitle(title: string): string {
  const words = title.split(' ');
  return words.length > 3 ? words.slice(0, Math.max(2, words.length - 2)).join(' ') : `${title} (draft)`;
}

function peopleOf(snapshot: Snapshot, projectId: string): string[] {
  const states = (snapshot.collaboratorStates ?? []).filter((s) => s.project_id === projectId && s.state === 'active').map((s) => s.user_id);
  const me = snapshot.user?.id ?? 'demo-user';
  return states.length ? states : [me];
}

function dayText(offset: number, now: number): string {
  const d = new Date(now + offset * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const DESCRIPTIONS: Array<[string, string]> = [
  ['Check the quotes and book before the end of the month.', 'Check the three quotes, compare the delivery times and book before the end of the month.'],
  ['Ask for the invoice, then send it to the accountant with the receipts from March and April, and keep a copy in the shared folder so nobody has to ask again next quarter.', 'Ask for the invoice, then send it to the accountant with the receipts from March, April and May, and keep a copy in the shared folder so nobody has to ask again next quarter.'],
  ['', 'Bring the signed form and a photo ID.'],
];
const LONG_COMMENT = 'I went through the options this morning. The first one is cheaper but takes three weeks, the second is faster but needs a deposit, and the third depends on whether Alex can free up Friday afternoon. My suggestion is to go with the second one, and to confirm the deposit with the team before we commit anything.\n\nLet me know if you would rather wait for the other quotes.';

/** One task's history: added, reworded, rescheduled, discussed, finished. */
function taskEvents(snapshot: Snapshot, id: string, now: number): ActivityEvent[] {
  const item = snapshot.items[id];
  if (!item) return [];
  const rnd = random(hash(id));
  const people = peopleOf(snapshot, item.project_id);
  const who = () => people[Math.floor(rnd() * people.length)];
  const events: ActivityEvent[] = [];
  const base = { object_type: 'task' as const, object_id: id, parent_project_id: item.project_id };
  let at = now - (1 + Math.floor(rnd() * 26)) * DAY - Math.floor(rnd() * 600) * MIN;
  const push = (event_type: ActivityKind, extra: Record<string, unknown> = {}, extraBase: Partial<ActivityEvent> = {}) => {
    const via = rnd() < 0.22 ? ['Claude', 'ChatGPT', 'Todoist Automations'][Math.floor(rnd() * 3)] : null;
    events.push({ id: `${id}-${events.length}`, event_type, event_date: new Date(at).toISOString(), initiator_id: who(), extra_data: { content: item.content, ...(via ? { client: via } : {}), ...extra }, ...base, ...extraBase });
    at += Math.floor((0.2 + rnd() * 3) * DAY / 2) + 20 * MIN;
  };
  push('added');
  const steps = 2 + Math.floor(rnd() * 4);
  for (let i = 0; i < steps && at < now; i += 1) {
    const roll = rnd();
    if (roll < 0.3) push('updated', { last_content: earlierTitle(item.content) });
    else if (roll < 0.6) push('updated', { due_date: dayText(Math.floor(rnd() * 12), now), last_due_date: dayText(-Math.floor(rnd() * 5), now) });
    else if (roll < 0.75 && people.length > 1) push('updated', { responsible_uid: who(), last_responsible_uid: people[0] });
    else if (roll < 0.82) {
      const [before, after] = DESCRIPTIONS[Math.floor(rnd() * DESCRIPTIONS.length)];
      push('updated', { last_description: before, description: after });
    } else if (roll < 0.9) push('added', { content: LONG_COMMENT }, { object_type: 'comment', object_id: `${id}-c${i}`, parent_item_id: id });
    else if (roll < 0.95) push('updated', { last_content: 'Looks good to me, going ahead.', content: 'Looks good to me, going ahead once the quote is signed.' }, { object_type: 'comment', object_id: `${id}-c${i}`, parent_item_id: id });
    else push('added', { content: 'Looks good to me, going ahead.' }, { object_type: 'comment', object_id: `${id}-c${i}`, parent_item_id: id });
  }
  if (item.checked && at < now) push('completed');
  return events;
}

/** A whole account's history, from the tasks it has. */
function allEvents(snapshot: Snapshot, now: number): ActivityEvent[] {
  const ids = Object.values(snapshot.items).filter((item) => !item.is_deleted && !item.projection).map((item) => item.id).sort();
  const events: ActivityEvent[] = [];
  for (const id of ids.slice(0, 48)) events.push(...taskEvents(snapshot, id, now));
  for (const project of Object.values(snapshot.projects)) {
    const people = peopleOf(snapshot, project.id);
    if (people.length > 1) {
      events.push({ id: `${project.id}-shared`, object_type: 'project', object_id: project.id, parent_project_id: project.id, event_type: 'shared',
        event_date: new Date(now - (6 + (hash(project.id) % 20)) * DAY).toISOString(), initiator_id: people[0], extra_data: { name: project.name, collaborator_id: people[1] } });
    }
  }
  Object.values(snapshot.projects).filter((p) => !p.is_deleted && !p.inbox_project).sort((a, b) => a.id.localeCompare(b.id)).forEach((project, i) => {
    const people = peopleOf(snapshot, project.id);
    const base = { object_type: 'project' as const, object_id: project.id, parent_project_id: project.id, extra_data: { name: project.name } };
    if (i % 3 === 0) events.push({ ...base, id: `${project.id}-added`, event_type: 'added', event_date: new Date(now - (1 + (hash(project.id) % 3)) * DAY - 5 * 3_600_000).toISOString(), initiator_id: people[0] });
    if (people.length > 1) events.push({ ...base, id: `${project.id}-left`, event_type: 'left', event_date: new Date(now - (1 + (hash(project.id) % 2)) * DAY - 9 * 3_600_000).toISOString(), initiator_id: people[1] });
    if (i % 4 === 1) events.push({ ...base, id: `${project.id}-archived`, event_type: 'archived', event_date: new Date(now - 2 * DAY - 3 * 3_600_000).toISOString(), initiator_id: people[0] });
  });
  return events;
}

const matches = (event: ActivityEvent, q: ActivityQuery): boolean =>
  (!q.objectType || event.object_type === q.objectType)
  && (!q.objectId || event.object_id === q.objectId || event.parent_item_id === q.objectId)
  && (!q.parentProjectId || event.parent_project_id === q.parentProjectId)
  && (!q.parentItemId || event.parent_item_id === q.parentItemId)
  && (!q.eventType || event.event_type === q.eventType)
  && (!q.initiatorId || event.initiator_id === q.initiatorId)
  && (!q.since || event.event_date >= q.since);

/** The matching events, newest first. A task's own log is its events and its comments'. */
export function demoActivity(snapshot: Snapshot, query: ActivityQuery, now = Date.now()): ActivityEvent[] {
  const source = query.objectType === 'task' && query.objectId ? taskEvents(snapshot, query.objectId, now) : allEvents(snapshot, now);
  return source.filter((event) => matches(event, query) && Date.parse(event.event_date) <= now).sort((a, b) => b.event_date.localeCompare(a.event_date));
}
