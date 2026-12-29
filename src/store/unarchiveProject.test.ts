import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/db/idb', () => ({
  saveSnapshot: vi.fn(async () => {}), reserveSnapshot: vi.fn(async () => ({ epoch: 'test', revision: 1 })),
  enqueue: vi.fn(async () => {}),
  dequeue: vi.fn(async () => {}),
  updateQueued: vi.fn(async () => {}),
  readQueue: vi.fn(async () => []),
}));
vi.mock('@/api/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/commands')>()),
  sendCommands: vi.fn(),
}));

import { sendCommands, type Command, type CommandResult } from '@/api/commands';
import { emptySnapshot, type Project } from '@/domain/types';
import { useStore } from './store';

const sent = vi.mocked(sendCommands);
const refresh = vi.fn(async () => {});
const archived = { id: 'old', name: 'Old', parent_id: 'gone', workspace_id: null, is_archived: true } as Project;
const answer = (commands: Command[], refused = false): CommandResult => ({
  responses: [], mapping: {}, delivered: commands.map((cmd) => cmd.uuid), undelivered: [],
  failures: refused ? commands.map((cmd) => ({ uuid: cmd.uuid, error: 'Forbidden' })) : [],
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('navigator', { onLine: true });
  vi.clearAllMocks();
  useStore.setState({
    demo: false, snapshot: emptySnapshot(), toasts: [], undoStack: [], pendingCount: 0, syncState: 'idle', refresh,
    prefs: { ...useStore.getState().prefs, locale: 'en' },
  });
  sent.mockImplementation(async (_token, commands) => answer(commands));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('restoring an archived project', () => {
  it('brings it back at the top level and reads everything once', async () => {
    expect(await useStore.getState().unarchiveProject(archived)).toBe(true);
    expect(sent.mock.calls[0][1].map((cmd) => cmd.type)).toEqual(['project_unarchive']);
    expect(useStore.getState().snapshot.projects.old).toMatchObject({ is_archived: false, parent_id: null });
    expect(refresh.mock.calls).toEqual([[true]]);
  });

  it('leaves it archived when Todoist refuses, and reads nothing', async () => {
    sent.mockImplementation(async (_token, commands) => answer(commands, true));
    expect(await useStore.getState().unarchiveProject(archived)).toBe(false);
    expect(useStore.getState().snapshot.projects.old).toBeUndefined();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does nothing offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(await useStore.getState().unarchiveProject(archived)).toBe(false);
    expect(sent).not.toHaveBeenCalled();
  });

  it('waits for a read under way, and gives up after a few tries', async () => {
    sent.mockImplementation(async (_token, commands) => {
      queueMicrotask(() => useStore.setState({ syncState: 'syncing' }));
      return answer(commands);
    });
    await useStore.getState().unarchiveProject(archived);
    useStore.setState({ syncState: 'syncing' });
    refresh.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refresh.mock.calls.length).toBeLessThanOrEqual(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
