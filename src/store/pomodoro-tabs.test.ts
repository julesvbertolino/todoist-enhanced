import { beforeEach, describe, expect, it, vi } from 'vitest';

const data = new Map<string, string>();
const listeners: Array<(event: { key: string | null; storageArea: unknown }) => void> = [];
const storage = {
  getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => { data.set(key, value); },
  removeItem: (key: string) => { data.delete(key); },
};
vi.stubGlobal('window', { localStorage: storage, addEventListener: (name: string, cb: typeof listeners[number]) => { if (name === 'storage') listeners.push(cb); } });
const { usePomodoro } = await import('./pomodoro');
const { idleState, startFocus, pause } = await import('@/domain/pomodoro');
const key = 'enhanced.pomodoro';
const notify = (changed: string) => listeners.forEach((f) => f({ key: changed, storageArea: storage }));

beforeEach(() => {
  data.clear();
  data.set('enhanced.pomodoro.owner', 'account-a');
  usePomodoro.setState({ owner: 'account-a', timer: idleState(), fullscreen: false, popover: null });
});

describe('Pomodoro state from another tab', () => {
  it('hydrates changes, stops without resurrecting and preserves a pause before the event arrives', () => {
    const running = startFocus(idleState(), 'task', Date.now());
    storage.setItem(key, JSON.stringify(running)); notify(key);
    expect(usePomodoro.getState().timer).toEqual(running);
    const paused = pause(running, Date.now());
    storage.setItem(key, JSON.stringify(paused));
    usePomodoro.getState().poll();
    expect(usePomodoro.getState().timer.status).toBe('paused');
    storage.setItem(key, JSON.stringify(idleState()));
    usePomodoro.getState().poll();
    expect(usePomodoro.getState().timer.status).toBe('idle');
    expect(JSON.parse(storage.getItem(key)!).status).toBe('idle');
  });
  it('does not expose or overwrite a different account timer', () => {
    const other = startFocus(idleState(), 'private-task', Date.now());
    storage.setItem('enhanced.pomodoro.owner', 'account-b');
    storage.setItem(key, JSON.stringify(other)); notify('enhanced.pomodoro.owner');
    expect(usePomodoro.getState().timer.status).toBe('idle');
    usePomodoro.getState().start(null, false);
    expect(JSON.parse(storage.getItem(key)!)).toEqual(other);
  });
  it('persists completion once and restores the finished state', () => {
    const running = startFocus(idleState(), null, Date.now() - 26 * 60_000);
    storage.setItem(key, JSON.stringify(running));
    usePomodoro.setState({ timer: running });
    usePomodoro.getState().poll();
    expect(usePomodoro.getState().timer).toMatchObject({ status: 'done', sessions: 1 });
    usePomodoro.getState().poll();
    expect(JSON.parse(storage.getItem(key)!)).toMatchObject({ status: 'done', sessions: 1 });
  });
});
