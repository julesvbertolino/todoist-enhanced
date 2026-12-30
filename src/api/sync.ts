import { CursorGuard } from './pagination';
import { ApiError, NotConnectedError, request } from './client';
import type {
  Collaborator, CollaboratorState, Filter, Folder, Item, Label, LiveNotification, Note, Project, Reminder,
  Section, Snapshot, TodoistUser, UserPlanLimits, Workspace,
} from '@/domain/types';

/** The resource types the app reads. Anything else Todoist offers is ignored. */
export const SYNC_RESOURCE_TYPES = [
  'items', 'projects', 'sections', 'labels', 'notes', 'project_notes',
  'reminders', 'user', 'collaborators', 'workspaces', 'live_notifications',
  'filters', 'completed_info', 'user_plan_limits',
] as const;

export interface SyncResponse {
  completed_info?: Array<{ project_id?: string; section_id?: string; item_id?: string; completed_items: number }>;
  sync_token: string;
  full_sync: boolean;
  items?: Item[];
  projects?: Project[];
  sections?: Section[];
  labels?: Label[];
  filters?: Filter[];
  folders?: Folder[];
  /** Complete REST folder collections read alongside this response. */
  refreshedFolderWorkspaces?: string[];
  /** Workspaces whose folders could not be read this time: their folders are kept as they were (#466). */
  failedFolderWorkspaces?: Array<{ id: string; error: unknown }>;
  notes?: Note[];
  /** Comments on projects rather than tasks; kept in the same collection as task comments. */
  project_notes?: Note[];
  reminders?: Reminder[];
  collaborators?: Collaborator[];
  workspaces?: Workspace[];
  live_notifications?: LiveNotification[];
  collaborator_states?: CollaboratorState[];
  collaborators_states?: CollaboratorState[];
  user?: TodoistUser;
  user_plan_limits?: UserPlanLimits;
  temp_id_mapping?: Record<string, string>;
  sync_status?: Record<string, 'ok' | { error_code: number; error: string; error_tag?: string }>;
}

/**
 * Reads from Todoist.
 *
 * Passing `*` asks for everything; passing the token from the previous call
 * asks only for what changed since. The caller keeps the returned token.
 */
/** A full sync of a large account is a big download; it gets longer than the usual deadline. */
const FULL_SYNC_TIMEOUT_MS = 60_000;
/** Folder changes have no incremental resource; refresh at most ten minutes apart. */
export const FOLDER_REFRESH_INTERVAL_MS = 10 * 60_000;
let lastFolderRefresh = 0;

export async function sync(syncToken: string, signal?: AbortSignal, knownWorkspaces: Record<string, Workspace> = {}): Promise<SyncResponse> {
  const response = await request<SyncResponse>('/sync', {
    method: 'POST',
    form: {
      sync_token: syncToken,
      resource_types: JSON.stringify(SYNC_RESOURCE_TYPES),
    },
    signal,
    timeoutMs: syncToken === '*' ? FULL_SYNC_TIMEOUT_MS : undefined,
  });
  if (!response || typeof response.sync_token !== 'string' || !response.sync_token || typeof response.full_sync !== 'boolean') {
    throw new Error('Todoist sent an invalid sync response');
  }
  // A new session/full sync and workspace changes always refresh immediately.
  // Folders are read again ten minutes after the last attempt, failed or not.
  if (!response.full_sync && syncToken !== '*' && !response.workspaces?.length && lastFolderRefresh && Date.now() - lastFolderRefresh < FOLDER_REFRESH_INTERVAL_MS) {
    return response;
  }
  // Folders have a separate REST resource. Read each team's complete collection
  // so renames, deletions and existing folders reach incremental clients too.
  const workspaces = Object.values(mergeCollection(knownWorkspaces, response.workspaces, response.full_sync));
  const teams = workspaces.filter((w) => !w.is_deleted && !w.is_archived);
  /* One workspace whose folders cannot be read (a guest without access, a
     workspace that has gone, a slow answer) used to fail the whole sync,
     the tasks it had just read included, and on every poll after (#466). Its
     folders are now kept as they were and read again with the others later. */
  const results = await Promise.all(teams.map(async (workspace) => {
    try {
      const all: Folder[] = [];
      let cursor: string | null = null;
      const guard = new CursorGuard();
      do {
        const query = new URLSearchParams({ workspace_id: workspace.id, limit: '200' });
        if (cursor) query.set('cursor', cursor);
        const page = await request<{ results: Folder[]; next_cursor: string | null }>(`/folders?${query}`, { signal });
        all.push(...page.results);
        guard.next(page.next_cursor);
        cursor = page.next_cursor;
      } while (cursor);
      return { id: workspace.id, folders: all };
    } catch (error) {
      // A caller that gave up, or a token that is no longer valid, is everyone's problem.
      if (signal?.aborted || error instanceof NotConnectedError || (error instanceof ApiError && error.isAuthError)) throw error;
      return { id: workspace.id, folders: null, error };
    }
  }));
  lastFolderRefresh = Date.now();
  const failed = results.filter((result) => result.folders === null);
  const unread = new Set(failed.map((result) => result.id));
  return {
    ...response,
    folders: [...(response.folders ?? []), ...results.flatMap((result) => result.folders ?? [])],
    refreshedFolderWorkspaces: [...new Set([...Object.keys(knownWorkspaces), ...workspaces.map((w) => w.id)])].filter((id) => !unread.has(id)),
    ...(failed.length ? { failedFolderWorkspaces: failed.map((result) => ({ id: result.id, error: result.error })) } : {}),
  };
}

type Keyed = { id: string; is_deleted?: boolean };

/**
 * Folds a sync response into the snapshot.
 *
 * A full sync replaces a collection outright. An incremental one merges, and
 * removes anything Todoist marked deleted, so the local copy never drifts.
 */
function mergeCollection<T extends Keyed>(
  current: Record<string, T>,
  incoming: T[] | undefined,
  fullSync: boolean,
): Record<string, T> {
  if (!incoming) return fullSync ? {} : current;
  if (!fullSync && incoming.length === 0) return current;
  const next: Record<string, T> = fullSync ? {} : { ...current };
  for (const entry of incoming) {
    if (entry.is_deleted) delete next[entry.id];
    else {
      const old = current[entry.id];
      next[entry.id] = old && JSON.stringify(old) === JSON.stringify(entry) ? old : entry;
    }
  }
  const keys = Object.keys(next);
  return keys.length === Object.keys(current).length && keys.every((id) => next[id] === current[id]) ? current : next;
}

/** One state per person per project; a full sync replaces the lot. */
function mergeStates(
  current: CollaboratorState[], incoming: CollaboratorState[] | undefined, fullSync: boolean,
): CollaboratorState[] {
  if (!incoming) return fullSync ? [] : current;
  if (!fullSync && incoming.length === 0) return current;
  const key = (state: CollaboratorState) => `${state.project_id}:${state.user_id}`;
  const next = new Map((fullSync ? [] : current).map((state) => [key(state), state]));
  for (const state of incoming) {
    if (state.is_deleted) next.delete(key(state));
    else next.set(key(state), state);
  }
  const values = [...next.values()];
  return JSON.stringify(values) === JSON.stringify(current) ? current : values;
}

/** Todoist's completed counts of one kind, from entries that also name sections and tasks. */
export function mergeCounts(
  current: Record<string, number> | undefined, info: SyncResponse['completed_info'], kind: 'project_id' | 'section_id', full: boolean,
): Record<string, number> {
  const next = {
    ...(full ? {} : current),
    ...Object.fromEntries((info ?? []).filter((entry) => entry[kind] && !entry.item_id && (kind === 'section_id' || !entry.section_id) && Number.isFinite(entry.completed_items))
      .map((entry) => [entry[kind]!, entry.completed_items])),
  };
  return current && JSON.stringify(next) === JSON.stringify(current) ? current : next;
}

export function applySync(snapshot: Snapshot, response: SyncResponse): Snapshot {
  const full = response.full_sync;
  const removed = response.refreshedFolderWorkspaces ?? [];
  const retained = Object.values(snapshot.folders ?? {}).filter((folder) => !removed.includes(folder.workspace_id));
  const incomingFolders = [...retained, ...(response.folders ?? [])];
  /* A workspace whose folders could not be read keeps the ones it had, on a
     full read as on an incremental one (#466). */
  const keepUnread = (response.failedFolderWorkspaces ?? []).length > 0;
  const folders = removed.length || keepUnread ? mergeCollection(snapshot.folders ?? {}, incomingFolders, true) : mergeCollection(snapshot.folders ?? {}, response.folders, full);
  const counts = mergeCounts(snapshot.completedProjectCounts, response.completed_info, 'project_id', full);
  /* A copy kept from before section counts existed is not whole until it is
     read in full: it stays absent rather than looking like zero. */
  const sectionCounts = full || snapshot.completedSectionCounts
    ? mergeCounts(snapshot.completedSectionCounts, response.completed_info, 'section_id', full) : undefined;
  return {
    folders,
    items: mergeCollection(snapshot.items, response.items, full),
    projects: mergeCollection(snapshot.projects, response.projects, full),
    sections: mergeCollection(snapshot.sections, response.sections, full),
    labels: mergeCollection(snapshot.labels, response.labels, full),
    filters: mergeCollection(snapshot.filters ?? {}, response.filters, full),
    /* Task comments and project comments are one collection here, told apart
       by `item_id` / `project_id`. A full sync rebuilds it from both. */
    notes: mergeCollection(
      mergeCollection(snapshot.notes, response.notes, full),
      response.project_notes,
      false,
    ),
    reminders: mergeCollection(snapshot.reminders, response.reminders, full),
    collaborators: mergeCollection(snapshot.collaborators, response.collaborators, full),
    workspaces: mergeCollection(snapshot.workspaces, response.workspaces, full),
    notifications: mergeCollection(snapshot.notifications ?? {}, response.live_notifications, full),
    collaboratorStates: mergeStates(snapshot.collaboratorStates ?? [], response.collaborator_states ?? response.collaborators_states, full),
    user: response.user && JSON.stringify(response.user) !== JSON.stringify(snapshot.user) ? response.user : snapshot.user,
    user_plan_limits: response.user_plan_limits ?? snapshot.user_plan_limits ?? null,
    completedProjectCounts: counts,
    ...(sectionCounts ? { completedSectionCounts: sectionCounts } : {}),
    syncToken: response.sync_token,
    syncedAt: Date.now(),
  };
}

/**
 * Puts the real id in place of every temporary one Todoist has resolved.
 *
 * Something created before Todoist answered is drawn under a temporary id.
 * Once the answer maps it to a real one, the placeholder must go — or the
 * thing shows twice, the placeholder beside the real copy the same answer
 * carried — and whatever pointed at the placeholder must point at the real
 * id instead: a subtask at its parent, a task at its new project or section.
 * A placeholder whose real copy did not come back is kept, under its real id.
 */
export function resolveTempIds(snapshot: Snapshot, mapping: Record<string, string>): Snapshot {
  if (Object.keys(mapping).length === 0) return snapshot;
  const real = <V extends string | null | undefined>(id: V): V =>
    (id && mapping[id] ? mapping[id] : id) as V;

  function settle<T extends { id: string }>(
    collection: Record<string, T>,
    relink: (entry: T) => T,
  ): Record<string, T> {
    const next: Record<string, T> = {};
    for (const [id, entry] of Object.entries(collection)) {
      const resolved = mapping[id];
      if (resolved) {
        if (collection[resolved]) continue;
        next[resolved] = relink({ ...entry, id: resolved });
      } else if (!next[id]) {
        next[id] = relink(entry);
      }
    }
    return next;
  }

  const items = settle(snapshot.items, (item) => {
    const parent = real(item.parent_id);
    const project = real(item.project_id);
    const section = real(item.section_id);
    return parent === item.parent_id && project === item.project_id && section === item.section_id
      ? item
      : { ...item, parent_id: parent, project_id: project, section_id: section };
  });
  const projects = settle(snapshot.projects, (project) => {
    const parent = real(project.parent_id);
    return parent === project.parent_id ? project : { ...project, parent_id: parent };
  });
  const sections = settle(snapshot.sections, (section) => {
    const project = real(section.project_id);
    return project === section.project_id ? section : { ...section, project_id: project };
  });
  const labels = settle(snapshot.labels, (label) => label);
  const filters = snapshot.filters ? settle(snapshot.filters, (filter) => filter) : undefined;
  const notes = settle(snapshot.notes, (note) => {
    const item = real(note.item_id);
    const project = real(note.project_id);
    return item === note.item_id && project === note.project_id
      ? note
      : { ...note, item_id: item, project_id: project };
  });
  const reminders = settle(snapshot.reminders, (reminder) => {
    const item = real(reminder.item_id);
    return item === reminder.item_id ? reminder : { ...reminder, item_id: item };
  });

  return { ...snapshot, items, projects, sections, labels, notes, reminders, ...(filters ? { filters } : {}) };
}

/**
 * Folds the answers to a write into the snapshot: each answer in the order it
 * came, then every temporary id resolved. The one way a write lands, whether
 * it went out at once or waited in the offline queue.
 */
export function applyWrite(
  snapshot: Snapshot,
  responses: SyncResponse[],
  mapping: Record<string, string>,
): Snapshot {
  const merged = responses.reduce((current, response) => applySync(current, response), snapshot);
  return resolveTempIds(merged, mapping);
}
