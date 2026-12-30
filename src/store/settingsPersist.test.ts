import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetIdbMemory } from '@/test/idbMemory';

vi.mock('@/db/idb', async () => (await import('@/test/idbMemory')).idbMemory());
vi.mock('@/api/auth', () => ({
  auth: { isConnected: () => true, set: vi.fn(async () => {}), disconnect: vi.fn(async () => {}) },
}));
vi.mock('@/api/sync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/sync')>()),
  sync: vi.fn(),
}));
vi.mock('@/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/client')>()),
  request: vi.fn(),
}));
vi.mock('@/api/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/commands')>()),
  sendCommands: vi.fn(),
}));

import * as idb from '@/db/idb';
import { sync } from '@/api/sync';
import { request } from '@/api/client';
import { sendCommands, type Command, type CommandResult } from '@/api/commands';
import { emptySnapshot, type Note, type TodoistUser } from '@/domain/types';
import { useStore } from './store';
import { defaultPreferences, readSettingsComment, settingsCommentContent } from './prefs';
import { loadPrefsDirty, prefsDirtySince, PREFS_DIRTY_KEY, resetPrefsDirty } from './preferences';
import { resetSyncGate } from './syncGate';
import { resetFailureStreak } from './sync';

const sent = vi.mocked(sendCommands);
const read = vi.mocked(sync);
const ok = (commands: Command[]): CommandResult => ({
  responses: [], failures: [], mapping: {}, delivered: commands.map((cmd) => cmd.uuid), undelivered: [],
});

/** The account's settings comment, as written by a device at `savedAt`. */
function accountSays(hour12: boolean, savedAt: number): Note {
  return {
    id: 'settings', project_id: 'inbox', item_id: null, is_deleted: false, file_attachment: null,
    posted_at: '2026-01-01T00:00:00Z', posted_uid: 'me',
    content: settingsCommentContent({ ...defaultPreferences('en'), hour12 }, savedAt),
  } as unknown as Note;
}

/** What the last settings write sent to Todoist says about the clock. */
function writtenHour12(): boolean | undefined {
  const writes = sent.mock.calls.flatMap((call) => call[1]).filter((cmd) => cmd.type === 'note_update');
  const last = writes.at(-1);
  return last ? readSettingsComment(String(last.args.content))?.hour12 : undefined;
}

/** A relaunch: the mark left on the device by the last session is read back. */
async function relaunchWithMark(since: number | null) {
  vi.mocked(idb.loadPrefs).mockImplementation(async (key: string) => (key === PREFS_DIRTY_KEY ? since : null) as never);
  await loadPrefsDirty();
}

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', {
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  });
  vi.clearAllMocks();
  resetIdbMemory();
  resetSyncGate();
  resetFailureStreak();
  resetPrefsDirty();
  sent.mockImplementation(async (_token, commands) => ok(commands));
  read.mockResolvedValue({ sync_token: 'next', full_sync: false });
  vi.mocked(request).mockResolvedValue({ results: [], next_cursor: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function start(localHour12: boolean, comment: Note) {
  const snapshot = emptySnapshot();
  snapshot.user = { id: 'me', inbox_project_id: 'inbox' } as TodoistUser;
  snapshot.syncToken = 'kept';
  snapshot.filters = {};
  snapshot.notes = { [comment.id]: comment };
  useStore.setState({
    demo: false, connected: true, snapshot, toasts: [], pendingCount: 0, syncState: 'idle',
    settingsChecked: true, prefs: { ...defaultPreferences('en'), hour12: localHour12, onboarded: true },
  });
}

describe('a setting changed just before the app closed', () => {
  it('is kept at the next launch, and written to the account, rather than replaced by the older one', async () => {
    start(true, accountSays(false, 1_000));
    await relaunchWithMark(2_000);
    await useStore.getState().refresh();
    expect(useStore.getState().prefs.hour12).toBe(true);
    await vi.waitFor(() => expect(writtenHour12()).toBe(true));
    expect(prefsDirtySince()).toBeNull();
  });

  it('gives way to settings another device wrote after it', async () => {
    start(true, accountSays(false, 3_000));
    await relaunchWithMark(2_000);
    await useStore.getState().refresh();
    expect(useStore.getState().prefs.hour12).toBe(false);
    expect(prefsDirtySince()).toBeNull();
  });

  it('without a mark, the account decides, as before', async () => {
    start(true, accountSays(false, 1_000));
    await relaunchWithMark(null);
    await useStore.getState().refresh();
    expect(useStore.getState().prefs.hour12).toBe(false);
  });

  it('is marked the moment it is made, before its write goes out', () => {
    start(false, accountSays(false, 1_000));
    useStore.getState().setPrefs({ hour12: true });
    expect(prefsDirtySince()).not.toBeNull();
    expect(idb.savePrefs).toHaveBeenCalledWith(PREFS_DIRTY_KEY, expect.any(Number));
  });
});

describe('a setting changed while the settings are being written', () => {
  it('merges a local change with a different setting written by another window', async () => {
    start(false, accountSays(false, 1_000));
    const remote = accountSays(false, 2_000);
    remote.content = settingsCommentContent({ ...defaultPreferences('en'), theme: 'dark' }, 2_000);
    vi.mocked(request).mockResolvedValue({ results: [remote], next_cursor: null });
    useStore.getState().setPrefs({ hour12: true });
    await useStore.getState().ensurePreferencesTask(true);
    const write = sent.mock.calls.flatMap((call) => call[1]).find((cmd) => cmd.type === 'note_update');
    const saved = readSettingsComment(String(write?.args.content));
    expect(saved?.hour12).toBe(true);
    expect(saved?.theme).toBe('dark');
  });
  it('is written too, once the write under way is done', async () => {
    start(false, accountSays(false, 1_000));
    let release: () => void = () => {};
    sent.mockImplementationOnce((_token, commands) => new Promise((resolve) => { release = () => resolve(ok(commands)); }));
    useStore.setState({ prefs: { ...useStore.getState().prefs, hour12: true } });
    const first = useStore.getState().ensurePreferencesTask(true);
    await vi.waitFor(() => expect(sent).toHaveBeenCalledTimes(1));

    // A second change while the first is still on its way.
    useStore.setState({ prefs: { ...useStore.getState().prefs, weekLabel: 'semaine' } });
    await useStore.getState().ensurePreferencesTask(true);
    release();
    await first;

    await vi.waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
    const last = sent.mock.calls[1][1].find((cmd) => cmd.type === 'note_update');
    expect(readSettingsComment(String(last?.args.content))?.weekLabel).toBe('semaine');
  });
});

describe('a settings write Todoist refuses', () => {
  it('is not sent again on every sync while nothing changed (INVALID_ARGUMENT_VALUE loop)', async () => {
    start(false, accountSays(false, 1_000));
    sent.mockImplementation(async (_token, commands) => ({
      responses: [], mapping: {}, undelivered: [], delivered: commands.map((cmd) => cmd.uuid),
      failures: commands.map((cmd) => ({ uuid: cmd.uuid, error: 'Invalid argument value', errorTag: 'INVALID_ARGUMENT_VALUE' })),
    }));
    useStore.setState({ prefs: { ...useStore.getState().prefs, hour12: true } });
    await useStore.getState().ensurePreferencesTask(true);
    expect(sent).toHaveBeenCalledTimes(1);
    for (let at = 0; at < 3; at += 1) await useStore.getState().ensurePreferencesTask();
    expect(sent).toHaveBeenCalledTimes(1);

    // A setting changed since is a different text, and is tried.
    useStore.setState({ prefs: { ...useStore.getState().prefs, weekLabel: 'semaine' } });
    await useStore.getState().ensurePreferencesTask(true);
    expect(sent).toHaveBeenCalledTimes(2);
  });
});

it('keeps a task added while the preference read is in flight', async () => {
  start(false, accountSays(false, 1_000));
  let release!: () => void;
  vi.mocked(request).mockImplementationOnce(() => new Promise(resolve => {
    release = () => resolve({ results: [accountSays(false, 2_000)], next_cursor: null });
  }));
  useStore.getState().setPrefs({ hour12: true });
  const writing = useStore.getState().ensurePreferencesTask(true);
  await vi.waitFor(() => expect(release).toBeDefined());
  const creating = useStore.getState().createTask({ content: 'New task', project_id: 'inbox' });
  release();
  await Promise.all([writing, creating]);
  expect(Object.values(useStore.getState().snapshot.items).map(item => item.content)).toEqual(['New task']);
  expect(writtenHour12()).toBe(true);
});

it('leaves legacy comments alone until a real change and never sends an oversized snapshot', async () => {
  const comment = accountSays(false, 1);
  comment.content = comment.content.split('\n')[0] + '\n\n{"onboarded":true}';
  start(false, comment);
  const state = useStore.getState();
  await state.ensurePreferencesTask();
  expect(sent).not.toHaveBeenCalled();
  useStore.setState({ prefs: { ...state.prefs, workspaceOrder: ['x'.repeat(15000)] } });
  await state.ensurePreferencesTask(true);
  expect(sent).not.toHaveBeenCalled();
  useStore.setState({ prefs: { ...state.prefs, hour12: true } });
  await state.ensurePreferencesTask(true);
  expect(writtenHour12()).toBe(true);
  await state.ensurePreferencesTask();
  expect(sent).toHaveBeenCalledTimes(1);
});

it.each(['{"v":3,"zip":"opaque"}', '{', '{"v":"2"}'])('preserves unreadable settings and duplicates: %s', async payload => {
  const unknown = accountSays(false, 10);
  unknown.content = unknown.content.split('\n')[0] + '\n\n' + payload;
  expect(readSettingsComment(unknown.content)).toBeNull();
  start(true, unknown);
  const state = useStore.getState();
  await state.ensurePreferencesTask(true);
  const valid = { ...accountSays(false, 1), id: 'other' };
  useStore.setState({ snapshot: { ...state.snapshot, notes: { [valid.id]: valid, [unknown.id]: unknown } } });
  await state.ensurePreferencesTask();
  await state.ensurePreferencesTask(true);
  expect(sent).not.toHaveBeenCalled();
});
