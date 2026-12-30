/** The shape of the store, shared by the slices that build it (see store.ts). */
import type { StateCreator } from 'zustand';
import type { Command } from '@/api/commands';
import type { CompletedItem, DisplayPriority, Item, Note, NoteAttachment, Snapshot, ViewPrefs, Project } from '@/domain/types';
import type { RecurrenceReading } from '@/domain/recurrence';
import type { Locale } from '@/i18n';
import type { DropTarget } from '@/domain/dnd';
import type { DustLedger } from '@/domain/views';
import type { Preferences } from './prefs';
import type { ProjectViewTab } from '@/domain/projectViews';

export type SyncState = 'idle' | 'loading' | 'syncing' | 'error' | 'offline';

export interface Toast {
  id: string;
  message: string;
  /** When set, the toast offers an undo that runs this. */
  undo?: () => void;
  /**
   * An error is read out at once by a screen reader, over whatever it was
   * saying, because it is about something that did not happen (#136). Every
   * other toast waits for its turn.
   */
  tone?: 'error';
  /** A button of its own that is not an undo, such as Reload after an update. */
  action?: { label: string; run: () => void };
}

/**
 * One step backwards.
 *
 * Every change that could already be undone from its toast is also kept here,
 * so the keyboard reaches what the mouse could: a toast lives eight seconds
 * and a regret often takes longer than that. The stack is shallow on purpose —
 * this is "that was wrong", not a document history — and it is never written
 * to disk, because an undo that outlives the session would be undoing
 * something Todoist may have changed twice over since.
 */
export interface UndoEntry {
  id: string;
  label: string;
  run: () => void | Promise<void>;
}

/**
 * The panels that slide in from the right. One at a time: opening one closes
 * whichever was open, so there is never a second column fighting for the page.
 */
export type SidePanel = 'insights' | 'time';

/** What the "I have time" panel is asked (#159): not remembered across a reload. */
export interface TimeFilter {
  /** How long you have, or null while none is chosen. */
  minutes: number | null;
  /** Where to look: the page the pill was opened from, or every open task. */
  scope: 'page' | 'everywhere';
  /** How the list is ordered: shortest first, longest first, or the most important first. */
  sort: 'duration' | 'longest' | 'priority';
}

/** What a saved filter is made of, when one is created or changed here. */
export interface FilterFields {
  name: string;
  query: string;
  color: string;
  is_favorite: boolean;
  description?: string;
}

export interface CreationEvents {
  onQueued: () => void;
  onRefused: () => void;
}

export interface AppState {
  ready: boolean;
  connected: boolean;
  snapshot: Snapshot;
  prefs: Preferences;
  syncState: SyncState;
  syncError: string | null;
  /** Account settings have been read successfully during this session. */
  settingsChecked: boolean;
  settingsUnavailable: boolean;
  pendingCount: number;
  toasts: Toast[];
  /** The most recent reversible changes, newest last. */
  undoStack: UndoEntry[];
  /** The task currently being dragged, so empty drop zones can reveal themselves. */
  draggingTaskId: string | null;
  /** True while a made-up account is loaded; nothing is sent to Todoist. */
  demo: boolean;
  /**
   * Every temporary id Todoist has resolved this session, to the real one.
   *
   * Things created before Todoist answered are drawn under a temporary id, and
   * a panel or an address may still be holding it when the answer lands —
   * after reconnecting, most of all. They look the real one up here.
   */
  resolvedIds: Record<string, string>;
  /** Why the last "Continue with Todoist" did not end signed in, for the connect screen. */
  signInError: 'denied' | 'failed' | null;
  /**
   * The Someday tasks kept on purpose, task id to the day they were kept
   * (#161). Local to this device: nothing about it is sent to Todoist.
   */
  dustKept: DustLedger;
  /** Keeps a task out of Gathering dust for another full delay, with an undo. */
  keepInSomeday: (id: string) => void;

  /* Lifecycle */
  init: () => Promise<void>;
  connect: (token: string) => Promise<boolean>;
  startDemo: () => void;
  disconnect: () => Promise<void>;
  /**
   * Reads what changed, after sending what is waiting. Right after a sign-in,
   * `signedIn` says whose copy the device held before it (`legacyOwner`), so
   * the outbox can be told apart by account before anything is sent (#129).
   */
  refresh: (full?: boolean, signedIn?: { legacyOwner: string | null }) => Promise<void>;
  startPolling: () => () => void;

  /* Preferences */
  setPrefs: (patch: Partial<Preferences>) => void;
  setViewPrefs: (viewKey: string, patch: Partial<ViewPrefs>) => void;
  /** Replaces a project's saved views (their names and order); null puts it back to its single default view (#333). */
  setProjectViews: (projectId: string, tabs: ProjectViewTab[] | null) => void;
  /** Remembers which saved view a project was last opened on, on this device. */
  setActiveView: (projectId: string, viewId: string) => void;
  /** Forgets the settings kept for the views that were deleted. */
  removeViewPrefs: (viewKeys: string[]) => void;
  setLocale: (locale: Locale) => void;
  /** Creates or updates the hidden Todoist task that is canonical for preferences. */
  /**
   * Writes the settings to their Inbox comment. `localChange` says the call
   * follows a change made here, which then wins over a comment found late.
   */
  ensurePreferencesTask: (localChange?: boolean) => Promise<void>;
  beginTourPreview: () => void;
  endTourPreview: () => void;

  /* Mutations */
  /**
   * Returns the id each temp id it sent resolved to — empty in demo mode, in
   * offline mode, and on refusal, where nothing was ever assigned one.
   */
  apply: (
    commands: Command[], optimistic: (snapshot: Snapshot) => Snapshot,
    /** `inTurn`: called from inside another write's answer, which already holds the turn (#468). */
    options?: { inTurn?: boolean; creation?: CreationEvents },
  ) => Promise<Record<string, string>>;
  /**
   * Whether the first-run dialog is up.
   *
   * In the store rather than in App because two very different things open
   * it: connecting an account that has never seen it, and asking for it again
   * from Settings, which is three components away.
   */
  walkthrough: boolean;
  setWalkthrough: (open: boolean) => void;
  /** Marks Todoist's notifications read (or unread); 'all' is every unread one. */
  markNotifications: (ids: string[] | 'all', unread?: boolean) => Promise<void>;
  /** Accepts or declines a project invitation carried by a notification. */
  answerInvitation: (notificationId: string, accept: boolean) => Promise<void>;
  /** Invites by e-mail; `role` only means something in a team workspace. */
  shareProject: (projectId: string, email: string, role?: string) => Promise<void>;
  removeCollaborator: (projectId: string, email: string) => Promise<void>;
  /** Changes what a member may do in a workspace project. */
  changeRole: (projectId: string, userId: string, role: string) => Promise<void>;
  /** Leaves a project somebody else shared: drops it from the snapshot once Todoist agrees. */
  leaveProject: (projectId: string) => Promise<void>;
  /** Assigns a task to a collaborator of its project, or to nobody. */
  loadProjectPeople: (projectId: string, force?: boolean) => Promise<void>;
  assignTask: (itemId: string, userId: string | null) => Promise<void>;
  updateTask: (id: string, args: Record<string, unknown>) => Promise<void>;
  /** Posts a comment on a task, with a file already uploaded when there is one. */
  /** False when Todoist refused it, so the field can give the draft back. */
  addComment: (itemId: string, content: string, attachment?: NoteAttachment | null, notify?: string[]) => Promise<boolean>;
  /** Posts a comment on the project itself. False when Todoist refused it. */
  addProjectComment: (projectId: string, content: string, attachment?: NoteAttachment | null, notify?: string[]) => Promise<boolean>;
  /** Rewrites a comment's text. */
  updateComment: (id: string, content: string) => Promise<void>;
  deleteComment: (id: string) => Promise<void>;
  /** Adds or takes back the current user's reaction to a comment. */
  toggleReaction: (id: string, emoji: string) => Promise<void>;
  /** A copy of a task, with the subtasks still open under it, right after the original. */
  duplicateTask: (id: string) => Promise<void>;
  /** Gives a task a repeat rule, leaving the date for Todoist to resolve. */
  /* Takes the rule and the language it was written in, which is all Todoist
     needs: where the reading came from is the caller's business. */
  /** `date`: the day (and time) the rule lands on first, when it is known (#202). */
  setRecurrence: (id: string, rule: Pick<RecurrenceReading, 'string' | 'lang'> & { date?: string }) => Promise<void>;
  /**
   * Writes several estimates at once, as one request.
   *
   * Filling in a page's missing estimates is a single act, so it costs a
   * single round trip and undoes as a single mistake.
   */
  setEstimates: (entries: Array<{ id: string; minutes: number | null }>) => Promise<void>;
  toggleTask: (id: string) => Promise<void>;
  /**
   * The Logbook row a task was just opened from (#103): the date it was
   * completed on, and what the panel can show if Todoist cannot be asked.
   */
  logbookEntry: CompletedItem | null;
  setLogbookEntry: (entry: CompletedItem | null) => void;
  /**
   * Makes sure a task the snapshot does not hold — one completed before this
   * device's last sync — is there to open, fetched from Todoist with its
   * comments. `gone` is a task Todoist no longer has.
   */
  loadTask: (id: string) => Promise<'ready' | 'gone' | 'offline'>;
  /**
   * Ticks several tasks off as one act: one request, one toast and one undo
   * that puts them all back. A recurring task rolls on to its next date.
   */
  completeTasks: (ids: string[]) => Promise<void>;
  removeTask: (id: string) => Promise<void>;
  /** Deletes several tasks as one act, with one undo that puts them all back. */
  removeTasks: (ids: string[]) => Promise<void>;
  /**
   * Writes deleted tasks back, subtrees included, with their comments. They
   * come back under new ids: this is the undo for a deletion already sent.
   */
  restoreTasks: (items: Item[], notes?: Note[]) => Promise<void>;
  /** Sends several tasks to the same destination, as one change and one undo. */
  sendManyTo: (ids: string[], target: DropTarget, destination: string | null) => Promise<void>;
  /**
   * The same field change across a selection.
   *
   * The fields are computed per task rather than passed once, because the
   * useful bulk edits are relative to what each task already carries —
   * dropping a tag is a different list for every task in the set. What is
   * overwritten is read back first, so the whole pass is one undo.
   */
  updateMany: (
    ids: string[],
    fieldsFor: (item: Item) => Record<string, unknown> | null,
    message: string,
  ) => Promise<void>;
  /** Moves a selection into a project or one of its sections, as one change and one undo. */
  moveMany: (
    ids: string[],
    target: { project_id: string; section_id: string | null },
    destination: string,
  ) => Promise<void>;
  /**
   * Puts a selection inside one task as its subtasks, in the order given (#166).
   * All of it or none of it: true when every task is now under the target.
   */
  nestMany: (ids: string[], parentId: string) => Promise<boolean>;
  createTaskId: (args: Record<string, unknown>, events?: CreationEvents) => Promise<string | null>;
  createTask: (args: Record<string, unknown>) => Promise<boolean>;
  /** Independent tasks, all in one request: the screen shows them at once. */
  createTasks: (list: Array<Record<string, unknown>>) => Promise<boolean>;
  moveTask: (id: string, target: { project_id?: string; section_id?: string | null }) => Promise<void>;
  /**
   * Sends a task to a destination, by the same table drag and drop uses.
   *
   * One rule for "make this today" wherever it is asked for, and one undo.
   */
  sendTo: (id: string, target: DropTarget, destination: string | null) => Promise<void>;
  setTaskLabels: (id: string, labels: string[]) => Promise<void>;
  setTaskPriority: (id: string, priority: DisplayPriority) => Promise<void>;
  renameLabel: (id: string, name: string) => Promise<void>;
  setLabelFavourite: (id: string, favourite: boolean) => Promise<void>;
  setLabelColour: (id: string, color: string) => Promise<void>;
  /** Deletes a tag in Todoist, which also takes it off every task. */
  deleteLabel: (id: string) => Promise<void>;
  /** Stars or unstars a saved filter, in Todoist as well. */
  setFilterFavourite: (id: string, favourite: boolean) => Promise<void>;
  /** Saves a new filter; resolves with its temporary id, or null when name or query is empty. */
  createFilter: (fields: FilterFields) => Promise<string | null>;
  updateFilter: (id: string, fields: Partial<FilterFields> & { order_key?: string }) => Promise<void>;
  deleteFilter: (id: string) => Promise<void>;
  /** The filters in their new order, and the one that was moved to get there. */
  reorderFilters: (ids: string[], moved: string) => Promise<void>;
  /**
   * Creates a tag.
   *
   * Todoist will accept a label name on a task it has never seen, but the tag
   * only becomes a thing you can find, colour and favourite once it exists as
   * a label of its own — so it is created outright rather than left implied.
   */
  createLabel: (name: string, color?: string, favourite?: boolean) => Promise<void>;
  /** A new tag and its first task in one go: the task carries it the moment it exists (#402). */
  createLabelOn: (taskId: string, name: string) => Promise<string | null>;
  /** Puts the tags in this order, which is also the order of the sidebar's favourites. */
  reorderLabels: (ids: string[]) => Promise<void>;
  /**
   * Puts these projects in this order.
   *
   * The ids are one set of siblings — the same parent, the same workspace —
   * because child_order only means anything inside one. Moving a project to a
   * different parent or workspace is a different act and is not this.
   */
  reorderProjects: (ids: string[]) => Promise<void>;
  /** Puts a parent's subtasks in the given order. */
  reorderSubtasks: (ids: string[]) => Promise<void>;
  /**
   * Puts a project inside another one, or back at the top level.
   *
   * Todoist nests projects, and the sidebar has always drawn the nesting; what
   * was missing was any way to make it from here. Passing null lifts the
   * project back out to the root of its workspace.
   */
  nestProject: (id: string, parentId: string | null) => Promise<void>;
  /** Moves a project, with its tasks, to a workspace or back to the personal space (null). */
  moveProjectToWorkspace: (id: string, workspaceId: string | null) => Promise<void>;
  skipOccurrence: (id: string) => Promise<void>;
  /** Advances every recurring task in a mixed selection, leaving one-off tasks alone. */
  skipOccurrences: (ids: string[]) => Promise<number>;
  /**
   * Creates a project, in a workspace when one is named and personal when
   * not. Returns the id it ends up under once the round trip settles — the
   * temp id it was optimistically created with, resolved to Todoist's real
   * one where a sync happened at all.
   */
  createProject: (
    name: string,
    color: string,
    workspaceId?: string | null,
    /** Places the new project next to an existing one instead of at the end. */
    anchor?: { siblingId: string; position: 'above' | 'below' } | null,
    /** The rest of what the sheet asks for, so creating and editing match. */
    extra?: { description?: string; icon?: string | null; favourite?: boolean; parentId?: string | null; folderId?: string | null; viewStyle?: 'list' | 'board'; access?: string },
  ) => Promise<string>;
  /** Renames a team workspace folder (#463). */
  renameFolder: (id: string, name: string) => Promise<void>;
  /** Deletes an EMPTY team folder. A folder that still holds projects is left alone. */
  deleteFolder: (id: string) => Promise<void>;
  /** Files a workspace project in a folder, or takes it out with `null`. */
  moveProjectToFolder: (id: string, folderId: string | null) => Promise<void>;
  /** Puts a project out of sight without destroying it. Todoist keeps the tasks. */
  archiveProject: (id: string) => Promise<void>;
  /** Brings an archived project back. False when it could not be done. */
  unarchiveProject: (project: Project) => Promise<boolean>;
  /** Deletes a project and everything in it. Todoist holds it for seven days. */
  deleteProject: (id: string) => Promise<void>;
  /**
   * Copies a project: its sections, and the open tasks inside them.
   *
   * Completed tasks, comments and history stay with the original — a copy is a
   * new start on the same shape of work, not a second record of the old one.
   */
  duplicateProject: (id: string, name: string) => Promise<void>;
  updateProjectFields: (id: string, args: Record<string, unknown>) => Promise<void>;
  updateSectionFields: (id: string, args: Record<string, unknown>) => Promise<void>;
  /** Creates a section at `index` and hands back its id, so the caller can focus its name. */
  /** A new section at `index`, under `name` or the untitled placeholder the list's field then selects. */
  createSection: (projectId: string, index: number, name: string, description?: string) => Promise<string>;
  /* `tempId` lets a caller know the new section's id before Todoist has
     answered, which this only does after the round trip (#186). */
  /** Moves a section, and the tasks in it, to a new position in its project. */
  moveSection: (id: string, index: number) => Promise<void>;
  /** Deletes a section. Todoist deletes the tasks inside it with it. */
  removeSection: (id: string) => Promise<void>;
  /** Archives a section, and with it the tasks inside; the toast offers the way back. */
  archiveSection: (id: string) => Promise<void>;
  /** Moves a section, with its tasks, to the end of another project. */
  moveSectionToProject: (id: string, projectId: string) => Promise<void>;
  /** Copies a section just below the original, with its open tasks and their subtasks. */
  duplicateSection: (id: string, name: string) => Promise<void>;

  /* Toasts */
  toast: (message: string, undo?: () => void, options?: { tone?: 'error'; action?: { label: string; run: () => void }; sticky?: boolean }) => void;
  dismissToast: (id: string) => void;

  /* Undo */
  /** Records a step backwards without showing a toast for it. */
  pushUndo: (label: string, run: () => void | Promise<void>) => void;
  /** Runs the newest undoable change backwards. Does nothing when there is none. */
  undo: () => Promise<void>;
  /** Runs one particular entry, by id, and takes it off the stack. */
  consumeUndo: (id: string) => Promise<void>;
  setDragging: (id: string | null) => void;
  /** True while a dragged sidebar project or task would nest rather than reorder. */
  nesting: boolean;
  setNesting: (nesting: boolean) => void;
  /** True while a dragged subtask has been pulled out far enough to leave its parent. */
  outdenting: boolean;
  setOutdenting: (outdenting: boolean) => void;
  /** The sidebar project in flight, so folders can offer themselves. */
  draggingProjectId: string | null;
  setDraggingProject: (id: string | null) => void;
  /** The tag being carried, by name, or null. */
  draggingTag: string | null;
  setDraggingTag: (name: string | null) => void;

  /**
   * The tasks picked out for a change made to all of them at once.
   *
   * Held in the store rather than in a page, because the bar that acts on the
   * selection is part of the shell and the rows that join it are several
   * components deep inside a view.
   */
  selection: string[];
  /** The endpoint the next Shift selection starts from. */
  selectionAnchor: string | null;
  toggleSelection: (id: string) => void;
  setSelectionAnchor: (id: string) => void;
  selectRange: (ids: string[], additive: boolean) => void;
  clearSelection: () => void;
  /** The section currently in flight, so the slots between sections can open up. */
  draggingSectionId: string | null;
  setDraggingSection: (id: string | null) => void;
  /** The right-hand panel that is open, if any. */
  sidePanel: SidePanel | null;
  openSidePanel: (panel: SidePanel) => void;
  /** Closes the panel, or only that one when it is the one that is open. */
  closeSidePanel: (panel?: SidePanel) => void;
  /** The one-time note for Todoist's people is up on the page. Lasts until the app is reloaded. */
  hireNote: boolean;
  setHireNote: (open: boolean) => void;
  timeFilter: TimeFilter;
  setTimeFilter: (patch: Partial<TimeFilter>) => void;



}

/** One slice of the store: its part of the state, built with the whole store's `set` and `get`. */
export type Slice<T> = StateCreator<AppState, [], [], T>;

export type SyncSlice = Pick<AppState, 'ready' | 'connected' | 'snapshot' | 'syncState' | 'syncError' | 'settingsChecked' | 'settingsUnavailable' | 'pendingCount' | 'demo' | 'resolvedIds' | 'signInError' | 'init' | 'connect' | 'startDemo' | 'disconnect' | 'refresh' | 'startPolling' | 'apply'>;
export type CollabSlice = Pick<AppState, 'markNotifications' | 'answerInvitation' | 'shareProject' | 'removeCollaborator' | 'changeRole' | 'leaveProject' | 'assignTask' | 'loadProjectPeople'>;
export type DustSlice = Pick<AppState, 'dustKept' | 'keepInSomeday'>;
export type PreferencesSlice = Pick<AppState, 'prefs' | 'walkthrough' | 'setPrefs' | 'setViewPrefs' | 'setProjectViews' | 'setActiveView' | 'removeViewPrefs' | 'setLocale' | 'ensurePreferencesTask' | 'beginTourPreview' | 'endTourPreview' | 'setWalkthrough'>;
export type TasksSlice = Pick<AppState, 'logbookEntry' | 'setLogbookEntry' | 'loadTask' | 'updateTask' | 'addComment' | 'addProjectComment' | 'updateComment' | 'deleteComment' | 'toggleReaction' | 'duplicateTask' | 'setRecurrence' | 'setEstimates' | 'toggleTask' | 'completeTasks' | 'removeTask' | 'removeTasks' | 'restoreTasks' | 'createTaskId' | 'createTask' | 'createTasks' | 'setTaskLabels' | 'setTaskPriority' | 'skipOccurrence' | 'skipOccurrences' | 'reorderSubtasks'>;
export type TasksMoveSlice = Pick<AppState, 'sendTo' | 'sendManyTo' | 'updateMany' | 'moveMany' | 'nestMany' | 'moveTask'>;
export type StructureSlice = Pick<AppState, 'createLabel' | 'createLabelOn' | 'renameLabel' | 'setLabelFavourite' | 'setLabelColour' | 'deleteLabel' | 'setFilterFavourite' | 'createFilter' | 'updateFilter' | 'deleteFilter' | 'reorderFilters' | 'reorderLabels' | 'reorderProjects' | 'nestProject' | 'moveProjectToWorkspace' | 'createProject' | 'renameFolder' | 'deleteFolder' | 'moveProjectToFolder' | 'archiveProject' | 'unarchiveProject' | 'deleteProject' | 'duplicateProject' | 'updateProjectFields' | 'createSection' | 'moveSection' | 'removeSection' | 'archiveSection' | 'moveSectionToProject' | 'duplicateSection' | 'updateSectionFields'>;
export type UiSlice = Pick<AppState, 'toasts' | 'undoStack' | 'draggingTaskId' | 'draggingSectionId' | 'nesting' | 'outdenting' | 'draggingProjectId' | 'draggingTag' | 'selection' | 'selectionAnchor' | 'toast' | 'dismissToast' | 'pushUndo' | 'undo' | 'consumeUndo' | 'setDraggingSection' | 'setDraggingTag' | 'setNesting' | 'setOutdenting' | 'setDraggingProject' | 'sidePanel' | 'openSidePanel' | 'closeSidePanel' | 'hireNote' | 'setHireNote' | 'timeFilter' | 'setTimeFilter' | 'toggleSelection' | 'setSelectionAnchor' | 'selectRange' | 'clearSelection' | 'setDragging'>;
