/**
 * Todoist resource shapes as returned by the v1 Sync API, plus the product-level
 * types layered on top of them.
 *
 * Naming follows the mapping fixed in the spec:
 *   product "list"    -> Todoist project
 *   product "group"   -> Todoist section
 *   product "context" -> Todoist workspace
 *   product "tag"     -> Todoist label
 */

/** Todoist stores priority inverted: 4 is the most urgent (P1), 1 the least (P4). */
export type TodoistPriority = 1 | 2 | 3 | 4;
/** The product speaks in P1..P4, which is what the user sees everywhere. */
export type DisplayPriority = 1 | 2 | 3 | 4;

export interface TodoistDue {
  date: string; // "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm:ss(Z)"
  timezone: string | null;
  string: string;
  lang: string;
  is_recurring: boolean;
}

export interface TodoistDeadline {
  date: string; // always a plain "YYYY-MM-DD"
  lang: string;
}

export interface TodoistDuration {
  amount: number;
  unit: 'minute' | 'day';
}

export interface Item {
  /** A local, read-only future occurrence; never persisted or sent to Todoist. */
  projection?: { sourceId: string; date: string };
  id: string;
  user_id: string;
  project_id: string;
  section_id: string | null;
  parent_id: string | null;
  content: string;
  description: string;
  priority: TodoistPriority;
  due: TodoistDue | null;
  deadline: TodoistDeadline | null;
  duration: TodoistDuration | null;
  labels: string[];
  child_order: number;
  /** Fractional-indexing position among siblings; null until Todoist migrates the task. */
  order_key?: string | null;
  day_order: number;
  collapsed: boolean;
  /** The same flag as Todoist's sync names it; `collapsed` is the REST spelling. */
  is_collapsed?: boolean;
  checked: boolean;
  is_deleted: boolean;
  added_at: string | null;
  completed_at: string | null;
  updated_at: string | null;
  responsible_uid: string | null;
  note_count?: number;
}

/** Native Todoist team folder, distinct from a project. */
export interface Folder {
  id: string;
  name: string;
  workspace_id: string;
  child_order: number;
  default_order?: number;
  default_order_key?: string | null;
  is_deleted?: boolean;
}

export interface Project {
  is_shared?: boolean;
  shared?: boolean;
  can_assign_tasks?: boolean;
  id: string;
  name: string;
  description?: string;
  /** Todoist's own project icon (one of its 49 names), absent or null for the default #. */
  icon?: string | null;
  color: string;
  parent_id: string | null;
  child_order: number;
  /** Fractional-indexing position among siblings; null until migrated, and for workspace projects. */
  order_key?: string | null;
  is_archived: boolean;
  is_deleted: boolean;
  is_favorite: boolean;
  inbox_project?: boolean;
  view_style?: string;
  workspace_id?: string | null;
  /**
   * Who can reach the project. `visibility` is `restricted`, `team` or `public`
   * as far as Todoist documents it; any other value is kept and shown as it comes.
   */
  access?: { visibility?: string; configuration?: Record<string, unknown> } | null;
  /** What the signed-in user is in this project: `CREATOR`, `ADMIN`, `READ_WRITE`… */
  role?: string;
  folder_id?: string | null;
  /** When the project was made, and, for an archived workspace project, when it was archived. */
  created_at?: string;
  archived_date?: string;
  /** Legacy/demo folder represented as a project. */
  is_folder?: boolean;
  collapsed?: boolean;
}

export interface Section {
  id: string;
  project_id: string;
  name: string;
  description?: string;
  section_order: number;
  /** Fractional-indexing position within the project; null until migrated. */
  order_key?: string | null;
  is_archived: boolean;
  is_deleted: boolean;
  collapsed?: boolean;
}

export interface Label {
  id: string;
  name: string;
  color: string;
  item_order: number;
  /** Fractional-indexing position among labels; null until migrated. */
  order_key?: string | null;
  is_deleted: boolean;
  is_favorite: boolean;
}

/**
 * A saved Todoist filter: a named query such as `today & p1`.
 *
 * The app never evaluates the query itself. Todoist does, through
 * `GET /tasks/filter`, so every operator and every language Todoist accepts
 * works here too.
 */
export interface Filter {
  id: string;
  name: string;
  query: string;
  /** Markdown; empty or absent when the filter has none. */
  description?: string;
  color: string;
  item_order: number;
  /** Fractional-indexing position among filters; null until migrated. */
  order_key?: string | null;
  is_deleted: boolean;
  is_favorite: boolean;
  /** Left over from a cancelled plan: Todoist refuses any change to it. */
  is_frozen?: boolean;
}

export interface Workspace {
  is_deleted?: boolean;
  is_archived?: boolean;
  id: string;
  name: string;
  logo_big?: string | null;
  /** `default_access_level` is what a project gets when its creator does not choose. */
  properties?: { default_access_level?: string } | null;
}

/** Who a project is shared with, and whether they have said yes. */
export interface CollaboratorState {
  is_deleted?: boolean;
  project_id: string;
  user_id: string;
  /** `active` and `invited` are the ones that matter here; Todoist also reports who declined or left. */
  state: string;
  role?: string;
}

export interface Collaborator {
  id: string;
  email: string;
  full_name: string;
  image_id: string | null;
  avatar_big?: string | null;
}

/**
 * One of Todoist's own notifications (a share invitation, a task assigned to
 * you, a comment…). Todoist's list of kinds is not documented and was not
 * read from a real account, so only the fields every kind seems to carry are
 * typed and everything else is read defensively (domain/notifications.ts).
 */
export interface LiveNotification {
  id: string;
  notification_type?: string;
  created_at?: string;
  created?: string;
  is_unread?: boolean;
  is_deleted?: boolean;
  from_uid?: string;
  project_id?: string;
  item_id?: string;
  invitation_id?: string;
  invitation_secret?: string;
  [extra: string]: unknown;
}

export interface Note {
  id: string;
  item_id: string | null;
  project_id: string | null;
  content: string;
  posted_at: string;
  posted_uid: string;
  is_deleted: boolean;
  file_attachment: NoteAttachment | null;
  /** Who reacted with which emoji. Todoist keeps these on the comment itself. */
  reactions?: Record<string, string[]> | null;
}

/** A file kept with a comment: uploaded to Todoist first, then linked. */
export interface NoteAttachment {
  file_name?: string;
  file_type?: string;
  file_url?: string;
  file_size?: number;
  resource_type?: string;
  upload_state?: string;
  /** Todoist's thumbnail of an image, when it made one. */
  image?: string;
}

export interface Reminder {
  id: string;
  item_id: string;
  type: 'relative' | 'absolute' | 'location';
  due: TodoistDue | null;
  minute_offset?: number;
  is_urgent?: boolean;
  notify_uid?: string;
  is_deleted: boolean;
}

/** Capabilities returned by Todoist for the current user's plan. */
export interface UserPlanInfo {
  reminders: boolean;
  reminders_at_due: boolean;
  max_reminders_time: number;
  max_reminders_location: number;
}

export interface UserPlanLimits { current: UserPlanInfo; next?: UserPlanInfo | null }

/** Status fields are merged by Todoist; unknown effect properties must survive edits. */
export interface UserStatus {
  message?: string | null;
  emoji?: string | null;
  active_until?: string | null;
  effects?: { pause_notifications?: object | null; pause_activity?: object | null; [key: string]: unknown } | null;
}

export interface TodoistUser {
  id: string;
  email: string;
  full_name: string;
  status?: UserStatus | null;
  inbox_project_id: string;
  tz_info: { timezone: string; hours: number; minutes: number; is_dst: number };
  start_day: number; // 1 = Monday .. 7 = Sunday
  premium_status?: string;
  is_premium?: boolean;
  /** Minutes before a task with a time that Todoist's apps add a reminder; see `autoReminder.ts`. */
  auto_reminder?: number | null;
  lang?: string;
  image_id?: string | null;
  avatar_big?: string | null;
  karma?: number | null;
  karma_trend?: string | null;
  /** When the account was created, from the sync user (UTC, sometimes with microseconds). */
  joined_at?: string | null;
}

/** A completed task as returned by the completed-tasks endpoints. */
export interface CompletedItem {
  /** Creation time, when supplied by Todoist's completion history. */
  added_at?: string | null;
  /** Person who completed this occurrence, when Todoist supplies it. */
  completed_by_uid?: string | null;
  /** Whether this is an occurrence of a recurring task. */
  is_recurring?: boolean;
  /**
   * Listed only by Todoist's older history: an occurrence of a task that is no
   * longer recurring, or of a task deleted since. Its task details are today's,
   * or missing, so its creation date says nothing of this occurrence.
   */
  history_only?: boolean;
  responsible_uid?: string | null;
  id: string;
  task_id?: string;
  user_id: string;
  project_id: string;
  section_id: string | null;
  content: string;
  completed_at: string;
  labels?: string[];
  /** Todoist's own duration, read as an estimate like on an open task (#151). */
  duration?: TodoistDuration | null;
  priority?: TodoistPriority;
  note_count?: number;
}

/** Everything the app keeps about the account, kept in memory and mirrored to IndexedDB. */
export interface Snapshot {
  /** Optional for snapshots saved before native team folders were supported. */
  folders?: Record<string, Folder>;
  items: Record<string, Item>;
  projects: Record<string, Project>;
  sections: Record<string, Section>;
  labels: Record<string, Label>;
  /** Absent in a snapshot saved before filters were read (2.2). */
  filters?: Record<string, Filter>;
  workspaces: Record<string, Workspace>;
  collaborators: Record<string, Collaborator>;
  /** Absent in a snapshot saved before 2.0. */
  notifications?: Record<string, LiveNotification>;
  collaboratorStates?: CollaboratorState[];
  notes: Record<string, Note>;
  reminders: Record<string, Reminder>;
  user: TodoistUser | null;
  user_plan_limits?: UserPlanLimits | null;
  completedProjectCounts?: Record<string, number>;
  /** Absent in a snapshot saved before 2.49: a goal's page then asks for it once. */
  completedSectionCounts?: Record<string, number>;
  syncToken: string;
  syncedAt: number | null;
}

export const emptySnapshot = (): Snapshot => ({
  items: {},
  projects: {},
  sections: {},
  labels: {},
  workspaces: {},
  collaborators: {},
  notes: {},
  reminders: {},
  user: null,
  syncToken: '*',
  syncedAt: null,
});

/** Todoist priority 4 means P1. This converts in both directions. */
export const toDisplayPriority = (p: TodoistPriority): DisplayPriority =>
  (5 - p) as DisplayPriority;
export const toTodoistPriority = (p: DisplayPriority): TodoistPriority =>
  (5 - p) as TodoistPriority;

/**
 * The prefix that makes a task uncompletable in Todoist.
 *
 * https://www.todoist.com/help/todoist/features/create-an-uncompletable-task-in-todoist
 * The main app and website drop the checkbox entirely for a task typed this
 * way, since there is nothing a click on it could do.
 */
export const UNCOMPLETABLE_PREFIX = '* ';

export const isUncompletable = (item: Pick<Item, 'content'>): boolean =>
  item.content.startsWith(UNCOMPLETABLE_PREFIX);

/** Keep the Todoist marker in stored content, but never show it as title text. */
export const displayTaskContent = (item: Pick<Item, 'content'>): string =>
  isUncompletable(item) ? item.content.slice(UNCOMPLETABLE_PREFIX.length) : item.content;

/**
 * What to store for a title edited on screen. The marker is never shown, so a
 * title typed without it must not take it away: the task would quietly become
 * completable (#613). Making it completable is the menu's job.
 */
export const storedTaskContent = (item: Pick<Item, 'content'>, title: string): string =>
  isUncompletable(item) && !title.startsWith(UNCOMPLETABLE_PREFIX) ? UNCOMPLETABLE_PREFIX + title : title;

/** Toggle the same marker Todoist uses, without changing the displayed title. */
export const toggleUncompletableContent = (item: Pick<Item, 'content'>): string =>
  isUncompletable(item) ? displayTaskContent(item) : UNCOMPLETABLE_PREFIX + item.content;


/** The technical labels the product reads. These are never translated. */
export const SYSTEM_LABELS = {
  quick: 'quick',
  automation: 'automation',
  waiting: 'waiting',
} as const;

export const DEFAULT_WEEK_LABEL = 'week';
/** The month's horizon: tasks for this month with no set day. Renamable, like the week's. */
export const DEFAULT_MONTH_LABEL = 'thismonth';

/**
 * The tag that means "committed to this week, but to no particular day".
 *
 * It is the one system label a board may already be using under another name —
 * plenty of people wrote `this_week` long before this app existed — so it is a
 * value rather than a constant. It lives here, next to the labels it belongs
 * with, instead of being threaded through every pure function that reads it:
 * `bucketOf` is called from a dozen places and none of them has any business
 * knowing about preferences. The store sets it once when preferences load and
 * again whenever the setting changes.
 */
export type EstimateStorage = 'tag' | 'duration';
let estimateStorageName: EstimateStorage = 'tag';
export const estimateStorage = (): EstimateStorage => estimateStorageName;
export const setEstimateStorage = (value: EstimateStorage | null): void => { estimateStorageName = value ?? 'tag'; };

let weekLabelName: string = DEFAULT_WEEK_LABEL;

export const weekLabel = (): string => weekLabelName;

export const setWeekLabel = (name: string): void => {
  weekLabelName = name.trim() || DEFAULT_WEEK_LABEL;
};

let monthLabelName: string = DEFAULT_MONTH_LABEL;

export const monthLabel = (): string => monthLabelName;

export const setMonthLabel = (name: string): void => {
  monthLabelName = name.trim() || DEFAULT_MONTH_LABEL;
};

/** The horizon tags a date replaces: the week's (whatever it is called) and `later`. */
export const withoutHorizons = (labels: string[]): string[] =>
  labels.filter((l) => {
    const name = l.toLowerCase();
    return name !== weekLabelName.toLowerCase() && name !== monthLabelName.toLowerCase();
  });

export const ESTIMATE_PREFIX = 'est-';

/** The bucket a task falls into, decided by the display-priority rules in the spec. */
export type Bucket = 'overdue' | 'today' | 'upcoming' | 'anytime' | 'someday';

export type ViewId =
  | 'inbox'
  | 'week'
  /** Today on its own, when the sidebar is set to separate it from the week. */
  | 'today'
  | 'upcoming'
  | 'month'
  | 'someday'
  | 'review'
  | 'dashboard'
  /** The activity log of the whole account (#440). */
  | 'activity'
  | 'settings'
  | 'project'
  | 'workspace'
  | 'label'
  | 'labels'
  /** One saved filter, by id. */
  | 'filter'
  /** Every saved filter, to open or star. */
  | 'filters'
  | 'matrix'
  | 'goals'
  | 'insights'
  | 'search';

export type DisplayMode = 'list' | 'board' | 'focus' | 'calendar' | 'table' | 'matrix';

export interface CalendarPrefs {
  presentation: '3-days' | 'week' | 'month';
  futureOccurrences: boolean;
  completed: boolean;
  coloration: 'priority' | 'project' | 'tag';
  /**
   * Where the No date panel takes its tasks from (#429): the page the
   * calendar belongs to (`view`) or `all`. Kept per view, like the rest.
   */
  undatedSource?: 'view' | 'all';
}

export type GroupKey =
  | 'assignee'
  /** What the page groups by when the user has chosen nothing: sections in a
   *  project, the fixed week layout in My week, flat elsewhere. */
  | 'none'
  | 'scheduled'
  | 'day'
  | 'week'
  | 'month'
  | 'year'
  | 'workspace'
  | 'project'
  | 'section'
  | 'priority'
  | 'label'
  | 'estimate'
  | 'step';

export type SortKey =
  | 'smart'
  | 'assignee'
  | 'manual'
  | 'priority'
  | 'due'
  | 'deadline'
  | 'project'
  | 'description'
  | 'added-desc'
  | 'added-asc'
  | 'alphabetical'
  | 'estimate-asc'
  | 'estimate-desc'
  | 'label';

export type DateFilter = 'all' | 'overdue' | 'today' | 'week' | 'next7' | 'month' | 'next30' | 'none';
export type CreatedFilter = 'all' | 'today' | 'last7' | 'last30';

export interface ViewFilters {
  date?: DateFilter;
  deadline?: DateFilter;
  created?: CreatedFilter;
  /** null = everyone, [] = nobody; @me and @unassigned are stable account-relative tokens. */
  assignees?: string[] | null;
  workspaces: string[];
  projects: string[];
  labels: string[];
  /**
   * Tags that hide a task: one with any of them is out, whatever else it carries
   * (#606). Optional, so preferences saved before it existed read as "none".
   */
  excludeLabels?: string[];
  priorities: DisplayPriority[];
  /** null = no estimate filter, true = estimated only, false = unestimated only */
  estimated: boolean | null;
  includeScheduled: boolean;
  showSubtasks: boolean;
  /** A project page only: also lists the project's completed tasks. */
  showCompleted: boolean;
}

export const defaultFilters = (viewKey?: string): ViewFilters => ({
  // A goal counts everyone's tasks, so it shows them too.
  assignees: viewKey && viewKey !== 'goals' && !viewKey.startsWith('project:') && !viewKey.startsWith('filter:')
    ? ['@me', '@unassigned'] : null,
  workspaces: [],
  projects: [],
  labels: [],
  priorities: [],
  estimated: null,
  includeScheduled: true,
  showSubtasks: true,
  showCompleted: false,
});

export type TableColumn = 'title' | 'date' | 'deadline' | 'priority' | 'estimate' | 'labels' | 'description' | 'project' | 'assignee';

/**
 * A page's own matrix settings (#450). What it leaves out follows the Matrix
 * page, so a page only ever holds what the user changed on it.
 */
export interface MatrixOverrides {
  urgent?: ('overdue' | 'today' | 'tomorrow' | 'after-tomorrow' | 'next-seven' | 'week'
    )[];
  important?: (1 | 2 | 3 | 4)[];
  layout?: 'list' | 'matrix';
}

export interface ViewPrefs {
  /** Set only when the user changed the matrix rules or layout on this page. */
  matrix?: MatrixOverrides;
  tableColumns?: TableColumn[];
  /** Every column, the title included, shown or not, in the order Display lists them: a column switched on again returns to its place. */
  tableOrder?: TableColumn[];
  /** Widths the user pulled, in pixels. A column absent from here has its default width. */
  tableWidths?: Partial<Record<TableColumn, number>>;
  /** Long titles and descriptions run over several lines instead of being cut (#299). */
  tableWrap?: boolean;
  tableColoration?: 'none' | 'priority' | 'date' | 'project';
  tableDescending?: boolean;
  /** A list keeps a centred reading width unless this is true: then it takes the whole page. */
  fullWidth?: boolean;
  calendar?: CalendarPrefs;
  mode: DisplayMode;
  group: GroupKey;
  sort: SortKey;
  filters: ViewFilters;
}

/**
 * What a page groups by before anyone has chosen anything.
 *
 * `none` is not "flat": in a project it is that project's own sections, which
 * is the grouping a project already has and the one it should open in. The
 * pages that draw from every project have no such structure of their own, and
 * on those the project is the thing a reader is actually looking for — which
 * of my projects is this backlog, this tag, about.
 */
const defaultGroup = (viewKey?: string): GroupKey => {
  if (!viewKey) return 'none';
  if (viewKey === 'someday' || viewKey === 'goals' || viewKey.startsWith('label:')) return 'project';
  if (viewKey === 'upcoming') return 'day';
  return 'none';
};

/**
 * What a view opens as.
 *
 * A project, the Inbox included, opens in its own order, the one arranged in
 * Todoist, subtasks too (#700). The pages that draw from several projects have
 * no order of their own, so they open by priority. A sort chosen on a view
 * stays chosen.
 */
export const defaultViewPrefs = (viewKey?: string): ViewPrefs => ({
  mode: 'list',
  group: defaultGroup(viewKey),
  /* Upcoming is read in time order: by date (then Todoist's own order within
     a day) inside each day, week or month (#98). The matrix keeps the order it
     always had, date then priority, and lets it be changed (#447). */
  sort: viewKey === 'upcoming' ? 'due' : viewKey === 'matrix' ? 'smart'
    : viewKey === 'inbox' || viewKey?.startsWith('project:') ? 'manual' : 'priority',
  filters: defaultFilters(viewKey),
});
