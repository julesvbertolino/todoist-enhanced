import { isUncompletable } from '@/domain/types';
import { matchesTaskDates } from '@/domain/dateFilters';
import { STEPS, stepOf, type Step } from '@/domain/steps';
import { matchesAssignee, assigneeName } from '@/domain/assignees';
import {
  displayTaskContent, toDisplayPriority,
  type GroupKey, type Item, type Project, type Snapshot,
  type SortKey, type ViewFilters,
} from '@/domain/types';
import { estimateOf, effectiveEstimate } from '@/domain/estimates';
import { dueDate, deadlineDate, hasTime } from '@/domain/dates';
import { differenceInCalendarDays, startOfDay, startOfMonth, startOfWeek, startOfYear } from 'date-fns';
import { bucketOf, hasLabel, isOpen, isQuick, splitQuick } from '@/domain/views';
import type { RowOrder } from '@/domain/dnd';
import { PREFERENCES_TASK_CONTENT } from './prefs';
import { byChildOrder, byLabelOrder, bySectionOrder } from '@/domain/orderKey';

/**
 * The workspace filter's stand-in for "My projects".
 *
 * Todoist's personal space isn't a workspace at all — it's just the absence
 * of one, `workspace_id: null` — so there is no real id to put in
 * `filters.workspaces` for it. This is never a real Todoist id (those are
 * numeric strings), so it can share the same array without colliding.
 */
export const PERSONAL_WORKSPACE = 'personal';

/** Index of parent id to its children, built once per snapshot. */
export function childIndex(snapshot: Snapshot): Map<string, Item[]> {
  const index = new Map<string, Item[]>();
  for (const item of Object.values(snapshot.items)) {
    if (!item.parent_id || item.is_deleted) continue;
    const bucket = index.get(item.parent_id);
    if (bucket) bucket.push(item);
    else index.set(item.parent_id, [item]);
  }
  for (const bucket of index.values()) bucket.sort(byChildOrder);
  return index;
}

export const makeChildrenOf =
  (index: Map<string, Item[]>) =>
  (parentId: string): Item[] =>
    index.get(parentId) ?? [];

/** Every open task, with tasks living in archived projects left out. */
export function openItems(snapshot: Snapshot): Item[] {
  return Object.values(snapshot.items).filter((item) => {
    if (item.content === PREFERENCES_TASK_CONTENT) return false;
    if (!isOpen(item)) return false;
    /* An archived section takes its tasks out of sight with it (#185). */
    const section = item.section_id ? snapshot.sections[item.section_id] : undefined;
    if (section?.is_archived) return false;
    const project = snapshot.projects[item.project_id];
    return !project || (!project.is_archived && !project.is_deleted);
  });
}

/** Top-level tasks only: subtasks are rendered under their parent, not beside it. */
export const rootItems = (items: Item[]): Item[] => {
  const visible = new Set(items.map((item) => item.id));
  return items.filter((item) => !item.parent_id || !visible.has(item.parent_id));
};

/**
 * The roots of a date page (My week, Today, Upcoming): the top-level tasks,
 * plus every open subtask whose own day differs from the one its nearest open
 * ancestor is drawn on (#1). A subtask dated today under a parent dated
 * tomorrow, or under a parent with no date, has to be found on today. On the
 * same day it stays nested under its parent, so nothing is listed twice. It
 * stays under the parent on the parent's day as well: that is where it belongs.
 *
 * A page grouped by an attribute of the task (priority, tag, project…) asks
 * for the same of a subtask whose value differs from its parent's (#405):
 * Todoist counts every task in its own group, so a P2 subtask under a P4
 * parent is listed in P2 and, nested, under its parent.
 */
export function datedRoots(
  items: Item[],
  snapshot: Snapshot,
  group: GroupKey = 'none',
  options: { subtasks?: boolean; layout?: boolean | 'quick'; quick?: boolean; quickThreshold?: number } = {},
): Item[] {
  /* "Show subtasks" off puts away the ones nested under a parent and the ones listed alone. */
  if (options.subtasks === false) return rootItems(items);
  const now = new Date();
  const visible = new Set(items.map((item) => item.id));
  /* A day, or the overdue pile (overdue tasks share one block), or the week's
     flexible block, or nothing. */
  const dayOf = (item: Item) => bucketOf(item, now) === 'overdue' ? 'overdue' : item.due ? item.due.date.slice(0, 10) : bucketOf(item, now);
  /* The fixed layout of the week page also splits a day into Quick, untimed and timed. */
  const isQuickItem = (item: Item) => options.quick === true && isQuick(item, options.quickThreshold);
  /* Grouped by an attribute, the page still sets Quick apart (it leads the
     groups), but nothing else of the day layout applies. */
  const columnOf = (item: Item) => options.layout === 'quick' ? `${isQuickItem(item)}` : options.layout ? `${isQuickItem(item)}|${hasTime(item.due)}` : '';
  return items.filter((item) => {
    if (!item.parent_id || !visible.has(item.parent_id)) return true;
    /* No date and no `week` tag: it is on none of these pages, wherever it is drawn. */
    if (!item.due && bucketOf(item, now) === 'someday') return false;
    for (let id: string | null | undefined = item.parent_id, hops = 0; id && hops < 50; hops++) {
      const parent: Item | undefined = snapshot.items[id];
      if (!parent || !isOpen(parent)) { id = parent?.parent_id; continue; }
      return dayOf(parent) !== dayOf(item) || columnOf(parent) !== columnOf(item) || !sharesGroup(item, parent, group);
    }
    return true;
  });
}

/**
 * The top-level tasks of a page grouped by an attribute, plus every subtask
 * that attribute puts somewhere its parent is not (#405). It is found in its
 * own group and stays under its parent as well, where "Show subtasks" lists it.
 */
export function groupRoots(items: Item[], group: GroupKey, subtasks = true): Item[] {
  if (!subtasks) return rootItems(items);
  const byId = new Map(items.map((item) => [item.id, item]));
  return items.filter((item) => {
    const parent = item.parent_id ? byId.get(item.parent_id) : undefined;
    return !parent || !sharesGroup(item, parent, group);
  });
}

/** Whether `item` is drawn in every group its parent is, so nesting it there loses nothing. */
function sharesGroup(item: Item, parent: Item, group: GroupKey): boolean {
  switch (group) {
    case 'priority': return item.priority === parent.priority;
    case 'project': return item.project_id === parent.project_id;
    /* A subtask not yet placed by Todoist is in its parent's section. */
    case 'section': return (item.section_id ?? parent.section_id) === parent.section_id;
    case 'assignee': return item.responsible_uid === parent.responsible_uid;
    case 'estimate': return estimateOf(item) === estimateOf(parent);
    case 'step': return stepOf(item) === stepOf(parent);
    case 'label': {
      const own = item.labels.filter((l) => !l.startsWith('est-'));
      const theirs = new Set(parent.labels);
      return own.length === 0 ? parent.labels.every((l) => l.startsWith('est-')) : own.every((l) => theirs.has(l));
    }
    case 'scheduled': return Boolean(item.due) === Boolean(parent.due);
    case 'day': case 'week': case 'month': case 'year': {
      const own = dueDate(item), theirs = dueDate(parent);
      return (own ? bucketDateKey(own, group) : 'none') === (theirs ? bucketDateKey(theirs, group) : 'none');
    }
    default: return true;
  }
}

function visibleParent(item: Item, snapshot: Snapshot, visible: Set<string>): Item | undefined {
  for (let id: string | null | undefined = item.parent_id, hops = 0; id && hops < 50; hops++) {
    const parent: Item | undefined = snapshot.items[id];
    if (parent && isOpen(parent) && visible.has(parent.id)) return parent;
    id = parent?.parent_id;
  }
}

/** Ungrouped tag badges. Count each task once per case-insensitive label. */
export function labelCounts(items: Item[], snapshot: Snapshot): Map<string, number> {
  const counts = new Map<string, number>();
  const visible = new Set(items.map((item) => item.id));
  for (const item of items) {
    if (!item.labels.length || isUncompletable(item)) continue;
    const parent = visibleParent(item, snapshot, visible);
    for (const label of new Set(item.labels.map((name) => name.toLowerCase()))) {
      if (parent && hasLabel(parent, label)) continue;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * The tasks of a tag page. Todoist lists every open task carrying the tag, a
 * subtask included, so one whose parent does not carry it is a root here
 * (#402). One whose parent does carry it stays nested under it, listed once.
 */
export function labelRoots(items: Item[], label: string, snapshot: Snapshot, group: GroupKey = 'none', subtasks = true): Item[] {
  const visible = new Set(items.map((item) => item.id));
  return items.filter((item) => {
    if (!hasLabel(item, label)) return false;
    const parent = visibleParent(item, snapshot, visible);
    return !parent || (subtasks && (!hasLabel(parent, label) || !sharesGroup(item, parent, group)));
  });
}

export function applyFilters(
  items: Item[],
  filters: ViewFilters,
  snapshot: Snapshot,
  childrenOf: (id: string) => Item[],
  now = new Date(),
): Item[] {
  const matches = (item: Item) => {
    if (!matchesTaskDates(item, filters, snapshot.user?.start_day, now)) return false;
    if (!matchesAssignee(item, filters.assignees, snapshot)) return false;
    if (filters.projects.length > 0 && !filters.projects.includes(item.project_id)) return false;

    if (filters.workspaces.length > 0) {
      const workspaceId = snapshot.projects[item.project_id]?.workspace_id ?? null;
      const bucket = workspaceId ?? PERSONAL_WORKSPACE;
      if (!filters.workspaces.includes(bucket)) return false;
    }

    if (filters.labels.length > 0 && !filters.labels.some((l) => hasLabel(item, l))) return false;
    if (filters.excludeLabels?.some((l) => hasLabel(item, l))) return false;

    if (
      filters.priorities.length > 0 &&
      !filters.priorities.includes(toDisplayPriority(item.priority))
    ) {
      return false;
    }

    if (filters.estimated !== null) {
      const { minutes } = effectiveEstimate(item, childrenOf);
      if (filters.estimated && minutes === null) return false;
      if (!filters.estimated && minutes !== null) return false;
    }

    if (!filters.includeScheduled && item.due) return false;

    return true;
  };
  const datesActive = [filters.date, filters.deadline, filters.created].some((value) => value && value !== 'all');
  const descendantMatches = (item: Item, seen = new Set<string>()): boolean => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return childrenOf(item.id).some((child) => matches(child) || descendantMatches(child, seen));
  };
  return items.filter((item) => matches(item) || Boolean(datesActive && filters.showSubtasks && descendantMatches(item)));
}

export function countActiveFilters(filters: ViewFilters): number {
  let count = 0;
  if (filters.date && filters.date !== 'all') count++;
  if (filters.deadline && filters.deadline !== 'all') count++;
  if (filters.created && filters.created !== 'all') count++;
  if (filters.assignees != null) count += 1;
  if (filters.projects.length) count += 1;
  if (filters.workspaces.length) count += 1;
  if (filters.labels.length) count += 1;
  if (filters.excludeLabels?.length) count += 1;
  if (filters.priorities.length) count += 1;
  if (filters.estimated !== null) count += 1;
  if (!filters.includeScheduled) count += 1;
  if (!filters.showSubtasks) count += 1;
  if (filters.showCompleted) count += 1;
  return count;
}

/** Where a task sits in a hand-made order, or the end of it if it has no place yet. */
const dayRank = (item: Item): number =>
  (item.day_order > 0 ? item.day_order : Number.MAX_SAFE_INTEGER);

/** The hand-made order that is meaningful on the surface being rendered. */
const manualCompare = (
  a: Item, b: Item, order: RowOrder,
  /* Where each project sits in the sidebar (#182). Given, it settles a tie
     between two tasks nobody placed by hand, before falling back to who was
     added first. */
  projectRanks?: Map<string, number>,
): number =>
  order === 'day'
    ? dayRank(a) - dayRank(b)
      || projectRankOf(projectRanks, a) - projectRankOf(projectRanks, b)
      || (a.added_at ?? '').localeCompare(b.added_at ?? '')
      || a.id.localeCompare(b.id)
    : byChildOrder(a, b) || a.id.localeCompare(b.id);

const projectRankOf = (ranks: Map<string, number> | undefined, item: Item): number =>
  ranks?.get(item.project_id) ?? Number.MAX_SAFE_INTEGER;

/**
 * Every project's place in the sidebar, top to bottom, nested ones right
 * after their parent. The Inbox leads, as it does in Todoist. An archived
 * project is not in the sidebar, so it has no rank and sorts after the rest.
 */
export function projectRanks(snapshot: Snapshot, workspaceOrder: string[] = []): Map<string, number> {
  const ranks = new Map<string, number>();
  for (const project of Object.values(snapshot.projects)) {
    if (project.inbox_project) ranks.set(project.id, -1);
  }
  const visit = (node: ProjectNode) => {
    ranks.set(node.project.id, ranks.size);
    node.children.forEach(visit);
  };
  for (const group of projectTree(snapshot, workspaceOrder)) group.roots.forEach(visit);
  return ranks;
}

/**
 * A date sort's own order: the sooner date first, an undated task always
 * after every dated one. 0 when both are undated, so a caller that only
 * wants this as a tiebreaker (priority sorted by date next) falls through
 * to its own order between two undated tasks rather than treating them as
 * equal.
 */
const compareDue = (a: Item, b: Item): number => {
  const da = dueDate(a);
  const db = dueDate(b);
  if (!da && !db) return 0;
  if (!da) return 1;
  if (!db) return -1;
  /* On one day, a task with a time comes before one without, as in Todoist. */
  return startOfDay(da).getTime() - startOfDay(db).getTime()
    || Number(hasTime(b.due)) - Number(hasTime(a.due))
    || da.getTime() - db.getTime();
};

/** Todoist stores labels by id while a task carries their names. */
const labelOrderByName = (snapshot: Snapshot): Map<string, number> => {
  /* A rank rather than `item_order` itself: the labels are put in order the
     way everything else is, by `order_key` where Todoist has written one. */
  const order = new Map<string, number>();
  Object.values(snapshot.labels)
    .filter((label) => !label.is_deleted)
    .sort(byLabelOrder)
    .forEach((label, rank) => order.set(label.name.toLowerCase(), rank));
  return order;
};

export function sortItems(
  items: Item[],
  sort: SortKey,
  childrenOf: (id: string) => Item[],
  /* Which number "manual" means here. A list of one project is numbered by
     `child_order`; a list drawn from several can only be numbered by
     `day_order`, and a task never put in place by hand has neither. */
  order: RowOrder = 'project',
  snapshot?: Snapshot,
  /* The sidebar's order of spaces, so a tie is settled the way the sidebar
     reads (#407); without it "My projects" always comes first. Null for a
     list that is not about projects (Gathering dust reads by age). */
  workspaceOrder: string[] | null = [],
): Item[] {
  const copy = [...items];
  const estimate = (i: Item) => effectiveEstimate(i, childrenOf).minutes;

  // Only the label sort needs this, and needs it built once rather than
  // once per comparison.
  /* A list drawn from several projects reads in the sidebar's order (#182).
     A sort settles its ties by project first; only the manual sort lets the
     order placed by hand (`day_order`) come before it, as in Todoist. */
  const ranks = snapshot && (workspaceOrder || sort === 'project') && (order === 'day' || sort === 'project')
    ? projectRanks(snapshot, workspaceOrder ?? []) : undefined;
  const tie = (a: Item, b: Item) => (order === 'day' ? projectRankOf(ranks, a) - projectRankOf(ranks, b) : 0)
    || manualCompare(a, b, order, ranks);
  const labelPositions = snapshot ? labelOrderByName(snapshot) : new Map<string, number>();
  const labelRank = (item: Item): [bucket: number, position: number, unknown: string] => {
    const labels = item.labels.filter((label) => !label.toLowerCase().startsWith('est-'));
    if (labels.length === 0) return [2, Number.POSITIVE_INFINITY, ''];
    const known = labels
      .map((label) => labelPositions.get(label.toLowerCase()))
      .filter((position): position is number => position !== undefined);
    if (known.length > 0) return [0, Math.min(...known), ''];
    return [1, Number.POSITIVE_INFINITY, [...labels].sort().join('\u0000').toLowerCase()];
  };

  const compare = (a: Item, b: Item): number => {
    switch (sort) {
      case 'smart':
        /* Todoist's own order for Today and Upcoming: date and time, or the
           deadline when there is no date; then priority, deadline, manual
           order and finally the day the task was added. */
        return compareDue(a, b) || b.priority - a.priority
          || (a.deadline?.date ?? '9999').localeCompare(b.deadline?.date ?? '9999')
          || tie(a, b) || (a.added_at ?? '').localeCompare(b.added_at ?? '');
      case 'priority':
        // Todoist stores 4 as the most urgent, so the higher number comes first.
        // Same priority, then the sooner date: two P1s read in the order
        // they are due, not in whatever order they happen to sit in.
        return b.priority - a.priority || compareDue(a, b) || tie(a, b);
      case 'deadline':
        return (a.deadline?.date ?? '9999').localeCompare(b.deadline?.date ?? '9999') || tie(a, b);
      case 'project':
        return projectRankOf(ranks, a) - projectRankOf(ranks, b) || tie(a, b);
      case 'description':
        return (a.description ?? '').localeCompare(b.description ?? '') || tie(a, b);
      case 'due':
        return compareDue(a, b) || tie(a, b);
      case 'added-asc':
      case 'added-desc': {
        const direction = sort === 'added-asc' ? 1 : -1;
        return (a.added_at ?? '').localeCompare(b.added_at ?? '') * direction
          || tie(a, b);
      }
      case 'assignee': {
        if (!a.responsible_uid && b.responsible_uid) return 1;
        if (a.responsible_uid && !b.responsible_uid) return -1;
        return (snapshot ? assigneeName(snapshot, a.responsible_uid).localeCompare(assigneeName(snapshot, b.responsible_uid)) : 0)
          || (a.responsible_uid ?? '').localeCompare(b.responsible_uid ?? '')
          || tie(a, b);
      }
      case 'alphabetical':
        return displayTaskContent(a).localeCompare(displayTaskContent(b));
      case 'estimate-asc':
      case 'estimate-desc': {
        const direction = sort === 'estimate-asc' ? 1 : -1;
        const ea = estimate(a);
        const eb = estimate(b);
        if (ea === null && eb === null) return tie(a, b);
        if (ea === null) return 1;
        if (eb === null) return -1;
        return (ea - eb) * direction || tie(a, b);
      }
      case 'label': {
        const [bucketA, positionA, unknownA] = labelRank(a);
        const [bucketB, positionB, unknownB] = labelRank(b);
        return bucketA - bucketB
          || positionA - positionB
          || unknownA.localeCompare(unknownB)
          || tie(a, b);
      }
      case 'manual':
      default:
        return manualCompare(a, b, order);
    }
  };

  /* A completed task never competes with an open one for its place -- it
     sinks to the bottom of whatever list or group it's in, the way a
     finished item always does, whichever of the sorts above is asking.
     Only a project's own "show completed" toggle (ProjectView) ever hands
     this a checked item at all; everywhere else sorts only open tasks,
     where every comparison here falls through unchanged. */
  return copy.sort((a, b) => (
    a.checked !== b.checked ? (a.checked ? 1 : -1) : compare(a, b)
  ));
}

/**
 * The page's tasks with the quick ones taken out (#154), sorted the way the
 * page's Display sort asks.
 *
 * Display filters have already run: a task a filter hides is not in `items`,
 * so it is not in the group either. Off, nothing is taken, which is what the
 * Settings switch means: no Quick group anywhere.
 */
export function pullQuick(
  items: Item[],
  enabled: boolean,
  sort: SortKey,
  childrenOf: (id: string) => Item[],
  order: RowOrder,
  snapshot: Snapshot,
  now = new Date(),
  threshold = 5,
  workspaceOrder: string[] = [],
): { quick: Item[]; rest: Item[] } {
  if (!enabled) return { quick: [], rest: items };
  const { quick, rest } = splitQuick(items, now, threshold);
  return { quick: sortItems(quick, sort, childrenOf, order, snapshot, workspaceOrder), rest };
}

export interface Group {
  key: string;
  /** Already-translated title, or a translation key the caller resolves. */
  title: string;
  items: Item[];
}

export function groupItems(
  items: Item[],
  group: GroupKey,
  snapshot: Snapshot,
  labels: {
    step?: (step: Step) => string;
    none: string;
    overdue?: string;
    noProject: string;
    noSection: string;
    noEstimate: string;
    noLabel: string;
    unassigned?: string;
    unavailable?: string;
    priority: (p: number) => string;
    day: (d: Date | null) => string;
    /** A week's title, from its Monday; a month's, from its first day. */
    week?: (monday: Date) => string;
    month?: (first: Date) => string;
    year?: (first: Date) => string;
    scheduled: string;
    available: string;
  },
): Group[] {
  if (group === 'step') return STEPS.map((step) => ({ key: step, title: labels.step?.(step) ?? step, items: items.filter((item) => stepOf(item) === step) }));
  if (group === 'none') return [{ key: 'all', title: '', items }];

  const labelOrder = group === 'label' ? labelOrderByName(snapshot) : null;
  const buckets = new Map<string, { title: string; items: Item[] }>();
  const push = (key: string, title: string, item: Item) => {
    const bucket = buckets.get(key);
    if (bucket) bucket.items.push(item);
    else buckets.set(key, { title, items: [item] });
  };

  for (const item of items) {
    switch (group) {
      case 'assignee': {
        push(item.responsible_uid ?? 'none', item.responsible_uid ? assigneeName(snapshot, item.responsible_uid, labels.unavailable) : (labels.unassigned ?? labels.none), item);
        break;
      }
      case 'project': {
        const project: Project | undefined = snapshot.projects[item.project_id];
        push(item.project_id, project?.name ?? labels.noProject, item);
        break;
      }
      case 'section': {
        const section = item.section_id ? snapshot.sections[item.section_id] : undefined;
        push(item.section_id ?? 'none', section?.name ?? labels.noSection, item);
        break;
      }
      case 'workspace': {
        const workspaceId = snapshot.projects[item.project_id]?.workspace_id ?? 'personal';
        const workspace = snapshot.workspaces[workspaceId ?? ''];
        push(workspaceId ?? 'personal', workspace?.name ?? labels.none, item);
        break;
      }
      case 'priority': {
        const p = toDisplayPriority(item.priority);
        push(`p${p}`, labels.priority(p), item);
        break;
      }
      case 'scheduled':
        push(item.due ? 'scheduled' : 'available', item.due ? labels.scheduled : labels.available, item);
        break;
      case 'label': {
        const own = item.labels.filter((l) => !l.startsWith('est-'));
        if (own.length === 0) push('none', labels.noLabel, item);
        else for (const label of own) push(label, label, item);
        break;
      }
      case 'estimate': {
        const minutes = estimateOf(item);
        push(minutes === null ? 'none' : String(minutes), minutes === null ? labels.noEstimate : `${minutes} min`, item);
        break;
      }
      case 'day':
      case 'week':
      case 'month':
      case 'year': {
        /* A week runs Monday to Sunday and is named for itself, not for
           whichever of its days came first; so is a month (#98). */
        const d = dueDate(item) ?? (labels.overdue ? deadlineDate(item) : null);
        if (group === 'day' && labels.overdue && d && differenceInCalendarDays(d, new Date()) < 0) {
          push('overdue', labels.overdue, item);
          break;
        }
        const key = d ? bucketDateKey(d, group) : 'none';
        const start = d && (group === 'day' ? d : group === 'week' ? startOfWeek(d, { weekStartsOn: 1 }) : group === 'month' ? startOfMonth(d) : startOfYear(d));
        const title = !start ? labels.day(null)
          : group === 'week' ? (labels.week ?? labels.day)(start)
          : group === 'month' ? (labels.month ?? labels.day)(start)
          : group === 'year' ? (labels.year ?? labels.day)(start)
          : labels.day(start);
        push(key, title, item);
        break;
      }
      default:
        push('all', '', item);
    }
  }

  const result = [...buckets.entries()].map(([key, value]) => ({ key, ...value }));
  /* Groups keep their own order, whatever the sort: the sort is for the tasks
     inside each group. Taken from the order the tasks arrived in, the groups
     followed the sort — sorted by priority, the project holding a P1 jumped
     to the top of a list grouped by project. */
  if (group === 'assignee') {
    result.sort((a, b) => a.key === 'none' ? (b.key === 'none' ? 0 : 1) : b.key === 'none' ? -1 : a.title.localeCompare(b.title) || a.key.localeCompare(b.key));
  }
  if (group === 'project' || group === 'section' || group === 'workspace') {
    const rank = placeRanks(snapshot);
    const place = group === 'project' ? rank.project : group === 'section' ? rank.section : rank.workspace;
    result.sort((a, b) => place(a.key) - place(b.key) || a.title.localeCompare(b.title));
  } else if (group === 'priority') {
    result.sort((a, b) => a.key.localeCompare(b.key));
  }
  // Date groups read chronologically; tag groups follow the order maintained in Todoist.
  if (group === 'day' || group === 'week' || group === 'month' || group === 'year') {
    /* Overdue first, then the tasks with no date, then the dated ones in order. */
    const rank = (key: string) => key === 'overdue' ? 0 : key === 'none' ? 1 : 2;
    result.sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key));
  } else if (group === 'label') {
    result.sort((a, b) => {
      if (a.key === 'none') return 1;
      if (b.key === 'none') return -1;
      const aOrder = labelOrder?.get(a.key.toLowerCase()) ?? Number.POSITIVE_INFINITY;
      const bOrder = labelOrder?.get(b.key.toLowerCase()) ?? Number.POSITIVE_INFINITY;
      return aOrder - bOrder || a.title.localeCompare(b.title);
    });
  } else if (group === 'estimate') {
    result.sort((a, b) => {
      if (a.key === 'none') return 1;
      if (b.key === 'none') return -1;
      return Number(a.key) - Number(b.key);
    });
  }
  return result;
}

function bucketDateKey(date: Date, group: 'day' | 'week' | 'month' | 'year'): string {
  const y = date.getFullYear();
  if (group === 'year') return String(y);
  const m = String(date.getMonth() + 1).padStart(2, '0');
  if (group === 'month') return `${y}-${m}`;
  if (group === 'week') {
    // The week's Monday, so a week that straddles two months stays one week.
    return bucketDateKey(startOfWeek(date, { weekStartsOn: 1 }), 'day');
  }
  return `${y}-${m}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * Where projects, sections and workspaces sit, top to bottom, as the sidebar
 * draws them: the Inbox first, then each workspace's tree, a folder or a
 * parent before what it holds. A section follows its project, after the
 * project's tasks that have no section, in the project's own order. Anything
 * the sidebar does not show (archived, unknown) goes last.
 */
export function placeRanks(snapshot: Snapshot): {
  project: (id: string) => number;
  section: (id: string) => number;
  workspace: (id: string) => number;
} {
  const projects = new Map<string, number>();
  const workspaces = new Map<string, number>();
  const inbox = Object.values(snapshot.projects).find((p) => p.inbox_project && !p.is_deleted);
  if (inbox) projects.set(inbox.id, 0);
  const walk = (nodes: ProjectNode[]) => {
    for (const node of nodes) {
      projects.set(node.project.id, projects.size);
      walk(node.children);
    }
  };
  for (const workspace of projectTree(snapshot)) {
    workspaces.set(workspace.workspaceId ?? PERSONAL_WORKSPACE, workspaces.size);
    walk(workspace.roots);
  }

  const sections = new Map<string, number>();
  const bySection = new Map<string, Array<Snapshot['sections'][string]>>();
  for (const section of Object.values(snapshot.sections)) {
    if (section.is_deleted) continue;
    const list = bySection.get(section.project_id);
    if (list) list.push(section);
    else bySection.set(section.project_id, [section]);
  }
  for (const list of bySection.values()) {
    list.sort(bySectionOrder).forEach((section, at) => sections.set(section.id, at + 1));
  }

  const last = Number.MAX_SAFE_INTEGER;
  const project = (id: string) => projects.get(id) ?? last;
  return {
    project,
    // Tasks with no section lead, as they do at the top of a project.
    section: (id: string) => {
      if (id === 'none') return -1;
      const section = snapshot.sections[id];
      if (!section) return last;
      return project(section.project_id) * 10_000 + (sections.get(id) ?? 9_999);
    },
    workspace: (id: string) => workspaces.get(id) ?? last,
  };
}

/** A project and whatever sits inside it, so folders can nest their contents. */
export interface ProjectNode {
  project: Project;
  children: ProjectNode[];
  /** Native team folder: never a task destination or a project mutation target. */
  nativeFolder?: boolean;
}

export interface WorkspaceGroup {
  workspaceId: string | null;
  name: string | null;
  roots: ProjectNode[];
}

/**
 * The sidebar's project tree.
 *
 * Todoist nests projects inside folders and inside other projects, so the
 * sidebar is built as a tree rather than a flat list, grouped by workspace.
 */
export function projectTree(snapshot: Snapshot, order: string[] = []): WorkspaceGroup[] {
  const visible = Object.values(snapshot.projects).filter(
    (p) => !p.is_archived && !p.is_deleted && !p.inbox_project,
  );

  const nodes = new Map<string, ProjectNode>(
    visible.map((project) => [project.id, { project, children: [] }]),
  );

  for (const folder of Object.values(snapshot.folders ?? {})) {
    if (folder.is_deleted) continue;
    nodes.set(folder.id, { nativeFolder: true, children: [], project: {
      id: folder.id, name: folder.name, workspace_id: folder.workspace_id,
      color: 'grey', child_order: folder.child_order ?? folder.default_order ?? 0,
      parent_id: null, is_archived: false, is_deleted: false, is_favorite: false, is_folder: true,
    } });
  }

  /* Every space keeps its heading even with nothing in it yet, so its first
     project can be added from there (#13). */
  const groups = new Map<string, ProjectNode[]>([['personal', []]]);
  for (const workspace of Object.values(snapshot.workspaces ?? {})) {
    const gone = workspace as { is_deleted?: boolean; is_archived?: boolean };
    if (!gone.is_deleted && !gone.is_archived) groups.set(workspace.id, []);
  }

  for (const node of nodes.values()) {
    const project = node.project;
    const parentId = project.folder_id ?? project.parent_id;
    const candidate = parentId ? nodes.get(parentId) : undefined;
    const parent = candidate && (candidate.project.workspace_id ?? null) === (project.workspace_id ?? null) ? candidate : undefined;
    if (parent) {
      parent.children.push(node);
      continue;
    }
    const key = project.workspace_id ?? 'personal';
    const bucket = groups.get(key);
    if (bucket) bucket.push(node);
    else groups.set(key, [node]);
  }

  const byOrder = (a: ProjectNode, b: ProjectNode) =>
    byChildOrder(a.project, b.project);
  for (const node of nodes.values()) node.children.sort(byOrder);

  return [...groups.entries()]
    .map(([key, roots]) => ({
      workspaceId: key === 'personal' ? null : key,
      name: key === 'personal' ? null : (snapshot.workspaces[key]?.name ?? null),
      roots: roots.sort(byOrder),
    }))
    /* The personal space leads, as in Todoist, until the person has put the
       groups in an order of their own. A group they have not placed yet goes
       after the ones they have, in the default order. */
    .sort((a, b) => {
      const rank = (g: WorkspaceGroup) => {
        const at = order.indexOf(g.workspaceId ?? 'personal');
        return at === -1 ? Number.MAX_SAFE_INTEGER : at;
      };
      return rank(a) - rank(b) || (a.workspaceId === null ? -1 : b.workspaceId === null ? 1 : 0);
    });
}

/** How many open tasks each project holds, for the sidebar counters. */
export function projectCounts(items: Item[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (isUncompletable(item)) continue;
    counts.set(item.project_id, (counts.get(item.project_id) ?? 0) + 1);
  }
  return counts;
}

/**
 * The projects that sit beside this one, in the order the sidebar shows them.
 *
 * Siblings share a parent and a workspace, because `child_order` only means
 * anything inside one list. A project at the root of a workspace and a project
 * at the root of the personal space are not in the same list, however alike
 * their rows look.
 */
export function siblingOrder(snapshot: Snapshot, projectId: string): string[] {
  const project = snapshot.projects[projectId];
  if (!project) return [];
  return Object.values(snapshot.projects)
    .filter((other) =>
      !other.is_archived &&
      !other.is_deleted &&
      !other.inbox_project &&
      (other.folder_id ?? other.parent_id ?? null) === (project.folder_id ?? project.parent_id ?? null) &&
      (other.workspace_id ?? null) === (project.workspace_id ?? null))
    .sort(byChildOrder)
    .map((other) => other.id);
}
