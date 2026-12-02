import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetIdbMemory } from '@/test/idbMemory';

vi.mock('@/db/idb', async () => (await import('@/test/idbMemory')).idbMemory());
vi.mock('@/api/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/commands')>()),
  sendCommands: vi.fn(),
}));
vi.mock('./helpers', async (importOriginal) => {
  const original = await importOriginal<typeof import('./helpers')>();
  return { ...original, settleFromServer: vi.fn(original.settleFromServer) };
});
vi.mock('@/api/userSettings', () => ({ readResetSubtasks: vi.fn(async () => false) }));

import { sendCommands } from '@/api/commands';
import { emptySnapshot } from '@/domain/types';
import { item } from '@/test/items';
import { settleFromServer } from './helpers';
import { useStore } from './store';

const sent = vi.mocked(sendCommands);
const weekly = { date: '2026-11-08', string: 'every sunday', lang: 'en', is_recurring: true } as never;
const sentCommands = () => sent.mock.calls.flatMap(([, commands]) => commands);
const types = () => sentCommands().map((c) => `${c.type}:${String(c.args.id)}`);

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.clearAllMocks();
  resetIdbMemory();
  sent.mockImplementation(async (_token, commands) => ({ responses: [], failures: [], mapping: {}, delivered: commands.map((c) => c.uuid), undelivered: [] }));
  const snapshot = emptySnapshot();
  snapshot.items.a = item({ id: 'a', content: 'Write the brief' });
  snapshot.items.b = item({ id: 'b', content: 'Send the quote' });
  snapshot.items.c = item({ id: 'c', content: 'Call back' });
  snapshot.items.review = item({ id: 'review', content: 'Weekly review', due: weekly });
  useStore.setState({ refresh: vi.fn(async () => {}), demo: false, snapshot, toasts: [], undoStack: [], pendingCount: 0, syncState: 'idle' });
});
afterEach(() => vi.unstubAllGlobals());

const items = () => useStore.getState().snapshot.items;

describe('completing a task', () => {
  it('says so, and the toast\'s Undo reopens the task', async () => {
    await useStore.getState().toggleTask('a');
    const { toasts } = useStore.getState();
    expect(toasts).toHaveLength(1);
    expect(toasts[0].undo).toBeTypeOf('function');
    expect(items().a.checked).toBe(true);

    toasts[0].undo?.();
    await vi.waitFor(() => expect(items().a.checked).toBe(false));
    expect(types()).toEqual(['item_complete:a', 'item_uncomplete:a']);
  });

  it('shares its step with Cmd+Z: using one takes the other away', async () => {
    await useStore.getState().toggleTask('a');
    await useStore.getState().undo();
    expect(items().a.checked).toBe(false);
    expect(useStore.getState().toasts).toHaveLength(0);
    expect(useStore.getState().undoStack).toHaveLength(0);
  });

  it('keeps one toast at a time, and Cmd+Z still reaches every step', async () => {
    await useStore.getState().toggleTask('a');
    await useStore.getState().toggleTask('b');
    await useStore.getState().toggleTask('c');
    expect(useStore.getState().toasts).toHaveLength(1);
    expect(useStore.getState().undoStack).toHaveLength(3);

    await useStore.getState().undo();
    await useStore.getState().undo();
    await useStore.getState().undo();
    expect(['a', 'b', 'c'].map((id) => items()[id].checked)).toEqual([false, false, false]);
  });

  it('stays silent when a task is reopened by ticking it again', async () => {
    await useStore.getState().toggleTask('a');
    useStore.setState({ toasts: [] });
    await useStore.getState().toggleTask('a');
    expect(useStore.getState().toasts).toHaveLength(0);
    expect(useStore.getState().undoStack).toHaveLength(2);
  });

  it('gives one toast for a whole selection', async () => {
    await useStore.getState().completeTasks(['a', 'b', 'review']);
    const { toasts } = useStore.getState();
    expect(toasts).toHaveLength(1);
    expect(toasts[0].message).toBe('3 tasks completed');
  });
});

describe('undoing a recurring task', () => {
  it('puts it back on the date it stood on, not just unticked', async () => {
    // Todoist answers the close with the task on its next date.
    sent.mockImplementationOnce(async (_token, commands) => {
      useStore.setState({ snapshot: { ...useStore.getState().snapshot, items: { ...items(), review: { ...items().review, checked: false, due: { date: '2026-11-15', string: 'every sunday', lang: 'en', is_recurring: true } as never } } } });
      return { responses: [], failures: [], mapping: {}, delivered: commands.map((c) => c.uuid), undelivered: [] };
    });
    await useStore.getState().toggleTask('review');
    expect(items().review.due?.date).toBe('2026-11-15');

    await useStore.getState().toasts[0].undo?.();
    await vi.waitFor(() => expect(sentCommands().some((c) => c.type === 'item_update')).toBe(true));
    expect(items().review.due?.date).toBe('2026-11-08');
    const restore = sentCommands().find((c) => c.type === 'item_update');
    expect(restore?.args).toMatchObject({ id: 'review', due: { date: '2026-11-08', string: 'every sunday', is_recurring: true } });
    expect(types()).not.toContain('item_uncomplete:review');
  });

  it('reopens a recurring task that was on its last occurrence and is really complete', async () => {
    await useStore.getState().toggleTask('review');
    // Todoist left it ticked: nothing rolled forward.
    useStore.setState({ snapshot: { ...useStore.getState().snapshot, items: { ...items(), review: { ...items().review, checked: true } } } });
    await useStore.getState().undo();
    expect(types()).toContain('item_uncomplete:review');
  });

  it('puts back the subtasks a reset had unticked', async () => {
    const snapshot = useStore.getState().snapshot;
    snapshot.items.step = item({ id: 'step', parent_id: 'review', checked: true });
    await useStore.getState().toggleTask('review');
    // Todoist (with "Reset sub-tasks") unticked the checklist while rolling on.
    useStore.setState({ snapshot: { ...useStore.getState().snapshot, items: { ...items(), step: { ...items().step, checked: false } } } });
    await useStore.getState().undo();
    expect(types()).toContain('item_complete:step');
  });
});

describe('undoing while the completion is still settling', () => {
  it('waits for Todoist\'s answer, so a recurring task goes back to its date rather than just unticked', async () => {
    // The close is acknowledged but the task is still ticked: the sync that
    // carries its next date has not come back yet.
    let settle!: () => void;
    vi.mocked(settleFromServer).mockImplementationOnce(() => new Promise<void>((resolve) => {
      settle = () => {
        useStore.setState({ snapshot: { ...useStore.getState().snapshot, items: { ...items(), review: { ...items().review, checked: false, due: { date: '2026-11-15', string: 'every sunday', lang: 'en', is_recurring: true } as never } } } });
        resolve();
      };
    }));
    sent.mockImplementationOnce(async (_token, commands) => {
      useStore.setState({ snapshot: { ...useStore.getState().snapshot, items: { ...items(), review: { ...items().review, checked: true } } } });
      return { responses: [], failures: [], mapping: {}, delivered: commands.map((c) => c.uuid), undelivered: [] };
    });

    void useStore.getState().toggleTask('review');
    await vi.waitFor(() => expect(settle).toBeTypeOf('function'));
    void useStore.getState().toasts[0].undo?.();
    await new Promise((resolve) => setTimeout(resolve, 20));
    // Nothing goes back before the task has settled on its next date.
    expect(types()).toEqual(['item_close:review']);

    settle();
    await vi.waitFor(() => expect(sentCommands().some((c) => c.type === 'item_update')).toBe(true));
    expect(types()).not.toContain('item_uncomplete:review');
    expect(items().review.due?.date).toBe('2026-11-08');
  });
});
