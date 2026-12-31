import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetIdbMemory } from '@/test/idbMemory';

vi.mock('@/db/idb', async () => (await import('@/test/idbMemory')).idbMemory());
vi.mock('@/api/auth', () => ({ auth: { isConnected: () => true, set: vi.fn(async () => {}), disconnect: vi.fn(async () => {}) } }));
vi.mock('@/api/completed', () => ({ fetchCompleted: vi.fn(async () => []) }));
vi.mock('@/api/workspaces', () => ({ fetchCompletionCounts: vi.fn(async () => ({ projects: { p: 4 }, sections: { s: 2 } })) }));
vi.mock('@/api/commands', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/commands')>()), sendCommands: vi.fn() }));

import { sendCommands, type Command, type CommandResult } from '@/api/commands';
import { fetchCompleted } from '@/api/completed';
import { fetchCompletionCounts } from '@/api/workspaces';
import { emptySnapshot, type Item, type TodoistUser } from '@/domain/types';
import type { Goal } from '@/domain/goals';
import { achieveGoal, deleteGoal, goalBook, readGoalHistory, reopenGoal, resetGoalReads, saveGoals, settleGoals } from './goals';
import { useStore } from './store';

const sent = vi.mocked(sendCommands);
const commands = () => sent.mock.calls.flatMap((call) => call[1]).map((one) => one.type);
const ok = (list: Command[]): CommandResult => ({ responses: [], failures: [], mapping: Object.fromEntries(list.filter((one) => one.temp_id).map((one, i) => [one.temp_id!, `note${sent.mock.calls.length}x${i}`])), delivered: list.map((one) => one.uuid), undelivered: [] });
const goal = (id: string, sources: string[] = ['p:p']): Goal => ({ id, name: id, date: '', state: 'active', sources, created: 1, at: 0 });
const goals = () => goalBook(useStore.getState().snapshot).goals;

vi.stubGlobal('navigator', { onLine: true });
beforeEach(() => {
  resetIdbMemory(); resetGoalReads(); sent.mockReset(); vi.mocked(fetchCompleted).mockClear(); vi.mocked(fetchCompletionCounts).mockClear();
  sent.mockImplementation(async (_token, list) => ok(list));
  useStore.setState({ demo: false, connected: true, resolvedIds: {}, refresh: vi.fn(async () => {}), snapshot: { ...emptySnapshot(), completedProjectCounts: { p: 4 }, completedSectionCounts: {}, user: { id: 'u', inbox_project_id: 'inbox', start_day: 1 } as TodoistUser } });
});

describe('goals in Todoist', () => {
  it('keeps one comment per goal and sends nothing when nothing changed', async () => {
    expect(await saveGoals([goal('a'), goal('b', [])])).toBe('ok');
    expect(commands()).toEqual(['note_add', 'note_add']);
    await saveGoals(goals());
    expect(commands()).toHaveLength(2);
    await saveGoals(goals().map((one) => one.id === 'a' ? { ...one, name: 'New' } : one));
    expect(commands().slice(2)).toEqual(['note_update']);
  });
  it('writes the achieved copy before it removes the goal, and both ways', async () => {
    await saveGoals([goal('a')]);
    expect(await achieveGoal(goals()[0])).toBe('ok');
    expect(commands()).toEqual(['note_add', 'note_add', 'note_delete']);
    expect(goals()).toMatchObject([{ id: 'a', state: 'achieved', done: 4, total: 4 }]);
    expect(Object.keys(useStore.getState().snapshot.notes)).toHaveLength(1);
    expect(await reopenGoal(goals()[0])).toBe('ok');
    expect(goals()).toMatchObject([{ id: 'a', state: 'active', sources: ['p:p'] }]);
    await deleteGoal(goals()[0]);
    expect(goals()).toEqual([]);
  });
  it('keeps the goal when Todoist refuses the achieved copy', async () => {
    await saveGoals([goal('a')]);
    sent.mockImplementationOnce(async (_token, list) => ({ ...ok(list), mapping: {}, failures: list.map((one) => ({ uuid: one.uuid, error: 'no' })) }));
    expect(await achieveGoal(goals()[0])).toBe('refused');
    expect(commands()).not.toContain('note_delete');
    expect(goals()).toMatchObject([{ id: 'a', state: 'active' }]);
  });
  it('refuses a goal too large for its comment instead of losing links', async () => {
    expect(await saveGoals([goal('a', Array.from({ length: 900 }, (_, n) => `t:6fFPHV272WW${n + 1000}`))])).toBe('full');
    expect(sent).not.toHaveBeenCalled();
  });
});

describe('the requests of the Goals page', () => {
  it('reads recent history once for ten minutes, however often the page opens', async () => {
    expect(await readGoalHistory()).toEqual([]);
    expect(fetchCompleted).not.toHaveBeenCalled();
    await saveGoals([goal('a')]);
    const at = new Date(2026, 11, 30, 12);
    await Promise.all(Array.from({ length: 20 }, () => readGoalHistory(at)));
    await readGoalHistory(new Date(at.getTime() + 9 * 60_000));
    expect(fetchCompleted).toHaveBeenCalledTimes(1);
    await readGoalHistory(new Date(at.getTime() + 11 * 60_000));
    expect(fetchCompleted).toHaveBeenCalledTimes(2);
  });
  it('does not retry a failed read on the next visit', async () => {
    await saveGoals([goal('a')]);
    vi.mocked(fetchCompleted).mockRejectedValueOnce(new Error('offline'));
    const at = new Date(2026, 11, 30, 12);
    expect(await readGoalHistory(at)).toEqual([]);
    await readGoalHistory(at);
    expect(fetchCompleted).toHaveBeenCalledTimes(1);
  });
  it('asks once for the section counts an older snapshot lacks', async () => {
    await saveGoals([goal('a')]);
    const { completedSectionCounts: _none, ...older } = useStore.getState().snapshot;
    useStore.setState({ snapshot: older });
    await readGoalHistory(); await readGoalHistory();
    await vi.waitFor(() => expect(useStore.getState().snapshot.completedSectionCounts).toEqual({ s: 2 }));
    expect(fetchCompletionCounts).toHaveBeenCalledTimes(1);
  });
  it('writes a settled task once', async () => {
    await saveGoals([goal('a', ['t:x'])]);
    const done = [{ id: 'x', project_id: 'q', section_id: null } as unknown as Item] as never;
    await settleGoals(done); await settleGoals(done);
    expect(commands()).toEqual(['note_add', 'note_update']);
    expect(goals()[0].sources).toEqual(['d:x']);
  });
});
