import { CursorGuard } from '@/api/pagination';
/** The preferences, and the settings comment that carries them across devices. */
import { latestSeenRelease, markReleaseSeen } from '@/domain/seenRelease';
import { canStoreDurations } from '@/domain/estimates';
import { request } from '@/api/client';
import { command, type Command, deleteItem, newUuid } from '@/api/commands';
import * as idb from '@/db/idb';
import { leaseTurn } from '@/db/lease';
import { mergePreferenceChanges } from '@/lib/mergeChanges';
import { setMonthLabel, setWeekLabel, type Note, type Snapshot } from '@/domain/types';
import { defaultSidebarNav } from '@/domain/sidebar';
import { detectLocale, loadLocale, translate } from '@/i18n';
import { buildDemoSnapshot } from '@/demo/demoData';
import { defaultPreferences, settingsKey, hydratePreferences, viewPrefs as readViewPrefs, PREFERENCES_TASK_CONTENT, SETTINGS_BUDGET, SETTINGS_COMMENT_MARKER, mergeSynced, readSettingsComment, settingsCommentContent, settingsCommentMatches, syncedPreferences, type Preferences } from './prefs';
import { schedulePersist } from './helpers';
import type { AppState } from './types';
import { hasOnboarded, markOnboarded } from '@/domain/onboarding';
import type { Slice, PreferencesSlice } from './types';

export const PREFS_KEY = 'preferences';

/** Local recap testing must not mark an unreleased version as seen on the account. */
const localRecapPreview = import.meta.env.DEV && import.meta.env.VITE_RECAP_PREVIEW === '1';

export let preferencesWriteTimer: number | null = null;

/** The settings Todoist last refused as a comment: not sent again until one changes. */
let refusedSettings: string | null = null;
export let creatingPreferencesTask = false;

export let tourSnapshotBackup: Snapshot | null = null;
/** The account's own preferences, kept aside while the tour shows its own (#4). */
let tourPrefsBackup: Preferences | null = null;
/** A setting changed during the tour (the Setup's last answers): written once it ends. */
let tourPrefsChanged = false;

/**
 * What the tour needs to find every one of its stops, whatever the account
 * chose: every sidebar entry, the matrix, the Quick group, My week as a list,
 * the sidebar open. The look (layout, background, accent, theme) stays the
 * person's own.
 */
const tourPreferences = (prefs: Preferences): Preferences => ({
  ...prefs,
  sidebarNav: defaultSidebarNav(),
  sidebarSearch: true,
  sidebarCounts: true,
  pomodoroEnabled: true,
  sidebarCollapsed: false,
  eisenhowerEnabled: true,
  showQuickGroup: true,
  weekLayout: 'unified',
  views: {},
  projectViews: {},
});

/**
 * When this device last changed a setting that has not reached the account yet.
 *
 * A setting changed and the app closed within the write's 300 ms, or changed
 * while the settings were already being written, stayed on this device only.
 * The next launch then read the account's older settings over it, and the
 * setting jumped back. Kept on the device, so a relaunch knows that its own
 * settings are newer than the account's and writes them instead of taking
 * the account's.
 */
export const PREFS_DIRTY_KEY = 'preferences-dirty';
const PREFS_BASE_KEY = 'preferences-dirty-base';
let dirtySince: number | null = null;
let dirtyBase: Preferences | null = null;
/** Changes to the settings since launch: a write only clears the mark it saw. */
let dirtyGeneration = 0;
/** A change made here arrived while the settings were being written: write again after. */
let writeAgain = false;
let journalWrites: Promise<void> = Promise.resolve();

function journalPreferenceChange(get: () => AppState, before: Preferences, after: Preferences): void {
  if (localRecapPreview) return;
  const owner = get().snapshot.user?.id;
  if (!get().connected || get().demo || !owner) return;
  journalWrites = journalWrites.catch(() => undefined).then(() => idb.appendPreferenceChange(owner, before, after));
  void journalWrites.catch(() => get().toast(translate(get().prefs.locale, 'sync.storageFailed'), undefined, { tone: 'error' }));
}

export async function loadPrefsDirty(): Promise<void> {
  const stored = await idb.loadPrefs<number>(PREFS_DIRTY_KEY);
  dirtySince = typeof stored === 'number' && Number.isFinite(stored) ? stored : null;
  dirtyBase = dirtySince === null ? null : await idb.loadPrefs<Preferences>(PREFS_BASE_KEY);
}

export function prefsDirtySince(): number | null {
  return dirtySince;
}

function markPrefsDirty(base?: Preferences) {
  if (localRecapPreview) return;
  dirtyGeneration += 1;
  if (dirtySince !== null) return;
  dirtySince = Date.now();
  dirtyBase = base ?? null;
  if (dirtyBase) void idb.savePrefs(PREFS_BASE_KEY, dirtyBase);
  void idb.savePrefs(PREFS_DIRTY_KEY, dirtySince);
}

export function clearPrefsDirty(generation?: number) {
  if (generation !== undefined && generation !== dirtyGeneration) return;
  if (dirtySince === null) return;
  dirtySince = null;
  dirtyBase = null;
  void idb.savePrefs(PREFS_BASE_KEY, null);
  void idb.savePrefs(PREFS_DIRTY_KEY, null);
}

/** For tests. */
export function resetPrefsDirty() {
  dirtySince = null; dirtyBase = null; dirtyGeneration = 0; writeAgain = false;
  if (preferencesWriteTimer) { clearTimeout(preferencesWriteTimer); preferencesWriteTimer = null; }
}

export function cancelPreferencesWrite() {
  if (preferencesWriteTimer) window.clearTimeout(preferencesWriteTimer);
  preferencesWriteTimer = null;
}

export function schedulePreferencesWrite(get: () => AppState) {
  if (localRecapPreview || !get().connected || get().demo) return;
  markPrefsDirty();
  if (preferencesWriteTimer) window.clearTimeout(preferencesWriteTimer);
  preferencesWriteTimer = window.setTimeout(() => {
    preferencesWriteTimer = null;
    void get().ensurePreferencesTask(true);
  }, 300);
}

/** The page is going away: a settings write still waiting its 300 ms goes now. */
export function flushPreferencesWrite(get: () => AppState) {
  if (!preferencesWriteTimer) return;
  window.clearTimeout(preferencesWriteTimer);
  preferencesWriteTimer = null;
  void get().ensurePreferencesTask(true);
}

/** Every settings comment on the Inbox, the current one first. */
export function settingsComments(snapshot: Snapshot): Note[] {
  const inbox = snapshot.user?.inbox_project_id;
  if (!inbox) return [];
  const stamp = (note: Note) => readSettingsComment(note.content)?.savedAt ?? 0;
  return Object.values(snapshot.notes)
    .filter((note) => !note.is_deleted && note.project_id === inbox && !note.item_id
      && note.content.startsWith(SETTINGS_COMMENT_MARKER))
    /* Todoist keeps no edit date on a comment, so the settings carry their
       own; a comment written before they did falls back to when it was posted. */
    .sort((a, b) => stamp(b) - stamp(a) || b.posted_at.localeCompare(a.posted_at));
}

/** The settings task of 1.12 and before, if the account still has one. */
export function legacySettingsTask(snapshot: Snapshot) {
  return Object.values(snapshot.items).find(
    (item) => !item.is_deleted && item.content === PREFERENCES_TASK_CONTENT,
  );
}

/**
 * The account's settings, laid over this device's.
 *
 * From the current Inbox comment, or — on an account not moved over yet —
 * from the old settings task. Null when the snapshot shows neither.
 */
export function remotePreferences(snapshot: Snapshot, local: Preferences): Preferences | null {
  const comment = settingsComments(snapshot)[0];
  const remote = comment ? readSettingsComment(comment.content) : null;
  /* This device changed a setting the account has not received yet: its
     settings are the newer ones, and they are written rather than replaced.
     Settings written to the account after that change, from another device,
     are newer still and win. */
  if (remote && dirtySince !== null) {
    if (dirtyBase) {
      const fresh = mergeSynced(local, remote, local.locale);
      const combined = mergePreferenceChanges(dirtyBase, local, fresh);
      dirtyBase = fresh;
      void idb.savePrefs(PREFS_BASE_KEY, fresh);
      return combined;
    }
    if ((remote.savedAt ?? 0) < dirtySince) {
      const seen = latestSeenRelease(snapshot.user?.id, local.seenVersion);
      return seen !== local.seenVersion ? { ...local, seenVersion: seen } : null;
    }
    clearPrefsDirty();
  }
  if (remote) {
    const merged = mergeSynced(local, remote, local.locale);
    return { ...merged, seenVersion: latestSeenRelease(snapshot.user?.id, merged.seenVersion) };
  }
  const legacy = legacySettingsTask(snapshot);
  if (legacy?.description.trim()) {
    try {
      const old = hydratePreferences(JSON.parse(legacy.description), local.locale);
      const merged = mergeSynced(local, syncedPreferences(old), local.locale);
      return { ...merged, seenVersion: latestSeenRelease(snapshot.user?.id, merged.seenVersion) };
    } catch {
      return null;
    }
  }
  const seen = latestSeenRelease(snapshot.user?.id, local.seenVersion);
  return seen !== local.seenVersion ? { ...local, seenVersion: seen } : null;
}

/**
 * Whether this account has been through the first run, carried both ways
 * between the device and the account's settings.
 *
 * Signing in on a second browser showed the walkthrough again even though the
 * settings it offers were already there: the "done" mark lived only in the
 * first browser's storage. Settings that say so, and settings written before
 * the mark existed (only an account that used the app has any), mark this
 * device; a device that already knows marks the settings, so the next browser
 * learns it too. A new account has neither and still gets its walkthrough.
 */
export function withOnboarding(snapshot: Snapshot, prefs: Preferences): Preferences {
  const userId = snapshot.user?.id;
  if (!userId) return prefs;
  const comment = settingsComments(snapshot)[0];
  const stored = comment ? readSettingsComment(comment.content) : null;
  const setUpElsewhere = stored
    ? stored.onboarded ?? ((stored.v ?? 1) < 2)
    : Boolean(legacySettingsTask(snapshot));
  if (setUpElsewhere || prefs.onboarded) markOnboarded(userId);
  return hasOnboarded(userId) && !prefs.onboarded ? { ...prefs, onboarded: true } : prefs;
}

/**
 * The Inbox's settings comments as Todoist has them right now.
 *
 * Asked before a comment is ever created. A snapshot kept from an older
 * version, or from before the comment existed, is read incrementally and
 * never learns of a comment that has not changed since — which is how an
 * account ended up with a new settings comment on every connection.
 */
export async function fetchSettingsComments(inbox: string): Promise<Note[] | null> {
  try {
    const found: Note[] = [];
    let cursor: string | undefined;
    const guard = new CursorGuard();
    do {
      const page = await request<{ results: Note[]; next_cursor?: string | null }>(
        '/comments', { query: { project_id: inbox, limit: 100, cursor } },
      );
      found.push(...page.results.filter((note) => note.content.startsWith(SETTINGS_COMMENT_MARKER)));
      guard.next(page.next_cursor);
      cursor = page.next_cursor ?? undefined;
    } while (cursor);
    return found;
  } catch {
    return null;
  }
}

let localeRequest = 0;

export const createPreferencesSlice: Slice<PreferencesSlice> = (set, get) => ({
  walkthrough: false,
  prefs: defaultPreferences(detectLocale()),
  setPrefs(patch) {
    if (patch.seenVersion && !get().demo) markReleaseSeen(get().snapshot.user?.id, patch.seenVersion);
    /* During the tour a change is the account's, not the tour's: it goes to
       the preferences kept aside, and is written when the tour ends. */
    if (tourPrefsBackup) {
      const before = tourPrefsBackup;
      tourPrefsBackup = { ...tourPrefsBackup, ...patch };
      journalPreferenceChange(get, before, tourPrefsBackup);
      tourPrefsChanged = true;
      if (get().connected && !get().demo) markPrefsDirty();
      void idb.savePrefs(PREFS_KEY, tourPrefsBackup);
      set({ prefs: tourPreferences({ ...get().prefs, ...patch }) });
      return;
    }
    if (get().connected && !get().demo) markPrefsDirty(get().prefs);
    const prefs = { ...get().prefs, ...patch };
    if (prefs.estimateStorage === 'duration' && !canStoreDurations(get().snapshot.user)) prefs.estimateStorage = 'tag';
    if (patch.weekLabel !== undefined) setWeekLabel(prefs.weekLabel);
    if (patch.monthLabel !== undefined) setMonthLabel(prefs.monthLabel);
    journalPreferenceChange(get, get().prefs, prefs);
    set({ prefs });
    void idb.savePrefs(PREFS_KEY, prefs);
    schedulePreferencesWrite(get);
  },
  setViewPrefs(viewKey, patch) {
    if (tourPrefsBackup) {
      /* A view arranged during the tour is the demo's: nothing is kept. */
      const current = readViewPrefs(get().prefs, viewKey);
      const { fullWidth, ...own } = patch;
      set({ prefs: { ...get().prefs, ...(fullWidth === undefined ? {} : { listFullWidth: fullWidth }), views: { ...get().prefs.views, [viewKey]: { ...current, ...own } } } });
      return;
    }
    if (get().connected && !get().demo) markPrefsDirty(get().prefs);
    const current = readViewPrefs(get().prefs, viewKey);
    /* Full width belongs to no page: it is the lists' as a whole (#403). */
    const { fullWidth, ...own } = patch;
    const prefs = {
      ...get().prefs,
      ...(fullWidth === undefined ? {} : { listFullWidth: fullWidth }),
      views: { ...get().prefs.views, [viewKey]: { ...current, ...own } },
    };
    journalPreferenceChange(get, get().prefs, prefs);
    set({ prefs });
    void idb.savePrefs(PREFS_KEY, prefs);
    schedulePreferencesWrite(get);
  },
  setProjectViews(projectId, tabs) {
    const projectViews = { ...get().prefs.projectViews };
    if (tabs) projectViews[projectId] = { tabs }; else delete projectViews[projectId];
    get().setPrefs({ projectViews });
  },
  setActiveView(projectId, viewId) {
    if (get().prefs.activeViews[projectId] === viewId) return;
    get().setPrefs({ activeViews: { ...get().prefs.activeViews, [projectId]: viewId } });
  },
  removeViewPrefs(keys) {
    const views = { ...get().prefs.views };
    for (const key of keys) delete views[key];
    get().setPrefs({ views });
  },
  setLocale(locale) {
    const request = ++localeRequest;
    void loadLocale(locale).then(() => {
      if (request !== localeRequest) return;
      get().setPrefs({ locale });
      document.documentElement.lang = locale;
      // The demo account is written in the interface language.
      if (get().demo) set({ snapshot: buildDemoSnapshot(locale) });
    }).catch(() => {
      // Keep the current language if the optional chunk cannot be loaded.
    });
  },
  /**
   * Writes the settings to their Inbox comment, creating it the first time.
   *
   * Nothing is sent when the comment already says the same. Before creating
   * one, Todoist is asked whether it already has one: if so, that comment is
   * brought into the snapshot and its settings are read, not overwritten.
   * Duplicates — from before this check existed — are removed, keeping the
   * most recently written. An account that still has the settings task from
   * 1.12 gets the comment and loses the task.
   */
  async ensurePreferencesTask(localChange = false) {
    if (localRecapPreview || !get().connected || get().demo || tourSnapshotBackup) return;
    localChange ||= dirtySince !== null;
    /* Already writing: a change made here since would be lost if this call
       simply stopped, and the next sync would read the old settings back. */
    if (creatingPreferencesTask) { if (localChange) writeAgain = true; return; }
    creatingPreferencesTask = true;
    const generation = dirtyGeneration;
    const owner = get().snapshot.user?.id;
    const stillOwner = () => Boolean(owner && get().connected && get().snapshot.user?.id === owner);
    const write = async () => {
    try {
      if (!stillOwner()) return;
      try { await journalWrites; } catch { return; }
      const changes = await idb.readPreferenceChanges<Preferences>(owner!);
      localChange ||= changes.length > 0;
      let snapshot = get().snapshot;
      const inbox = snapshot.user?.inbox_project_id;
      if (!inbox) return;

      // Keep local edits journaled without fetching all comments on each poll.
      if (localChange && settingsCommentContent(get().prefs).length > SETTINGS_BUDGET) return;
      let comments = settingsComments(snapshot);
      // Offline edits may update a known, readable comment; never create or
      // overwrite one while its account state is unknown or unreadable.
      if (!get().settingsChecked && (!localChange || comments.length === 0 || comments.some((note) => !readSettingsComment(note.content)))) return;
      // A different window may have changed a different setting since our
      // snapshot. Read under the cross-window lock and merge our actual edits.
      if (localChange && (dirtyBase || changes.length > 0) && get().settingsChecked) {
        const fetched = await fetchSettingsComments(inbox);
        if (!stillOwner() || fetched === null) return;
        if (fetched.length) {
          // Local edits can land while the comments request holds the network turn.
          snapshot = get().snapshot;
          const notes = { ...snapshot.notes };
          for (const note of fetched) notes[note.id] = note;
          snapshot = { ...snapshot, notes };
          comments = settingsComments(snapshot);
          const remote = readSettingsComment(comments[0].content);
          if (!remote) return;
          const local = get().prefs;
          const fresh = mergeSynced(local, remote, local.locale);
          const combined = changes.length
            ? changes.reduce((value, change) => mergePreferenceChanges(change.before, change.after, value), fresh)
            : mergePreferenceChanges(dirtyBase!, local, fresh);
          dirtyBase = fresh;
          void idb.savePrefs(PREFS_BASE_KEY, fresh);
          set({ snapshot, prefs: combined });
          void idb.savePrefs(PREFS_KEY, combined);
        } else if (comments.length === 0 && changes.length) {
          const combined = changes.reduce((value, change) => mergePreferenceChanges(change.before, change.after, value), get().prefs);
          set({ prefs: combined });
          void idb.savePrefs(PREFS_KEY, combined);
        }
      }
      if (comments.length === 0) {
        const fetched = await fetchSettingsComments(inbox);
        if (!stillOwner() || fetched === null) return; // unreachable: try again on the next sync
        if (fetched.length > 0) {
          const notes = { ...get().snapshot.notes };
          for (const note of fetched) notes[note.id] = note;
          set({ snapshot: { ...get().snapshot, notes } });
          snapshot = get().snapshot;
          comments = settingsComments(snapshot);
          /* Found after the fact. If this call follows a change made here,
             that change is what gets written; otherwise the comment is the
             account's settings and this device takes them. */
          const canonical = localChange ? null : remotePreferences(snapshot, get().prefs);
          if (canonical) {
            setWeekLabel(canonical.weekLabel);
            setMonthLabel(canonical.monthLabel);
            set({ prefs: canonical });
            void idb.savePrefs(PREFS_KEY, canonical);
          }
          schedulePersist(snapshot);
        }
      }

      if (!stillOwner()) return;
      // A newer or broken comment must never be treated as a stale duplicate.
      if (comments.some(note => !readSettingsComment(note.content))) return;
      const [current, ...duplicates] = comments;
      const prefs = get().prefs;
      const content = settingsCommentContent(prefs);
      if (content.length > SETTINGS_BUDGET) return;
      const commands: Command[] = [];
      let tempId: string | null = null;

      if (!current) {
        tempId = newUuid();
        commands.push({
          type: 'note_add', uuid: newUuid(), temp_id: tempId,
          args: { project_id: inbox, content },
        });
      } else if ((localChange || (readSettingsComment(current.content)?.v ?? 1) >= 2)
        && !settingsCommentMatches(current.content, prefs)) {
        /* Todoist refused exactly this text: sending it again on every sync
           only repeats the refusal. It waits for a setting to change. */
        if (refusedSettings === settingsKey(prefs)) return;
        commands.push(command('note_update', { id: current.id, content }));
      }
      for (const duplicate of duplicates) commands.push(command('note_delete', { id: duplicate.id }));
      const legacy = legacySettingsTask(snapshot);
      if (legacy) commands.push(deleteItem(legacy.id));
      if (commands.length === 0) {
        // The account already says this, unless what says so is still waiting to go.
        const queued = (await idb.readQueue()).some((cmd) => (cmd.type === 'note_update' && cmd.args.id === current?.id)
          || (cmd.type === 'note_add' && String(cmd.args.content ?? '').startsWith(SETTINGS_COMMENT_MARKER)));
        if (!queued) { await idb.removePreferenceChanges(changes.map((change) => change.id)); clearPrefsDirty(generation); }
        return;
      }

      const written = commands.some((cmd) => cmd.type === 'note_add' || cmd.type === 'note_update');
      await get().apply(commands, (state) => {
        const notes = { ...state.notes };
        if (current && written) notes[current.id] = { ...current, content };
        if (tempId) {
          notes[tempId] = {
            id: tempId, item_id: null, project_id: inbox, content,
            posted_at: new Date().toISOString(), posted_uid: state.user?.id ?? '',
            is_deleted: false, file_attachment: null,
          } as Note;
        }
        for (const duplicate of duplicates) delete notes[duplicate.id];
        const items = { ...state.items };
        if (legacy) delete items[legacy.id];
        return { ...state, notes, items };
      });
      /* Delivered: the account has this device's settings. Still in the
         outbox: the mark stays, and the next launch writes them again. */
      if (!stillOwner()) return;
      const sent = new Set(commands.map((cmd) => cmd.uuid));
      if (written && !(await idb.readQueue()).some((cmd) => sent.has(cmd.uuid))) {
        if (settingsComments(get().snapshot).some((note) => settingsCommentMatches(note.content, prefs))) {
          refusedSettings = null;
          await idb.removePreferenceChanges(changes.map((change) => change.id));
          clearPrefsDirty(generation);
        } else if (current) {
          /* Out of the outbox and still not in the account: Todoist refused it. */
          refusedSettings = settingsKey(prefs);
        }
      }
    } finally {
      creatingPreferencesTask = false;
      if (writeAgain) {
        writeAgain = false;
        if (stillOwner()) window.setTimeout(() => void get().ensurePreferencesTask(true), 0);
      }
    }
    };
    /* Waiting for another window's turn can run out. Nothing is lost then —
       the changes stay journaled and the mark stays set — so the next sync
       tries again; it must not surface as an unhandled rejection. */
    const waitedTooLong = (error: unknown) => (error instanceof DOMException && error.name === 'AbortError')
      || (error instanceof Error && /Timed out waiting for another window|Lost ownership of the sync turn/.test(error.message));
    try {
      if (typeof navigator !== 'undefined' && navigator.locks) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20_000);
        try { await navigator.locks.request<Promise<void>>(`tde-preferences:${owner}`, { signal: controller.signal }, write); }
        finally { clearTimeout(timeout); }
      } else if (typeof indexedDB !== 'undefined') {
        await leaseTurn(`tde-preferences:${owner}`, write);
      } else await write();
    } catch (error) {
      if (!waitedTooLong(error)) throw error;
    } finally {
      creatingPreferencesTask = false;
    }
  },
  /**
   * The tour always plays on the full demo view (#4), for a real account and
   * for the demo alike: the snapshot and the preferences are set aside, the
   * demo's tasks and the tour's preferences shown, and nothing is written to
   * Todoist while it runs (apply, refresh and the settings comment all stand
   * still). Both come back exactly on Done, Skip, Escape or a page change; a
   * reload never saw them replaced, since nothing of the tour is stored.
   */
  beginTourPreview() {
    if (tourSnapshotBackup) return;
    if (preferencesWriteTimer) { window.clearTimeout(preferencesWriteTimer); preferencesWriteTimer = null; tourPrefsChanged = true; }
    tourSnapshotBackup = get().snapshot;
    tourPrefsBackup = get().prefs;
    set({ snapshot: buildDemoSnapshot(get().prefs.locale), prefs: tourPreferences(get().prefs) });
  },
  endTourPreview() {
    if (!tourSnapshotBackup) return;
    const snapshot = tourSnapshotBackup;
    const prefs = tourPrefsBackup ?? get().prefs;
    const changed = tourPrefsChanged;
    tourSnapshotBackup = null;
    tourPrefsBackup = null;
    tourPrefsChanged = false;
    set({ snapshot, prefs });
    if (changed) schedulePreferencesWrite(get);
    /* What Todoist said while the tour was open was not read: read it now. */
    if (!get().demo) void get().refresh();
  },
  setWalkthrough(open) { set({ walkthrough: open }); },
});
