import { create } from 'zustand';
import {
  endSession, idleState, linkTask, pause, readPomodoro, resume, startBreak, startFocus, tick,
  type PomodoroState,
} from '@/domain/pomodoro';

const KEY = 'enhanced.pomodoro';
let sharedStorage = true;

const load = (now = Date.now()): PomodoroState => {
  try {
    const raw = window.localStorage.getItem(KEY);
    return readPomodoro(raw ? JSON.parse(raw) : null, now);
  } catch {
    return idleState();
  }
};

const OWNER_KEY = 'enhanced.pomodoro.owner';
const loadOwner = (): string | null | undefined => {
  if (!sharedStorage) return undefined;
  try { return window.localStorage.getItem(OWNER_KEY); } catch { sharedStorage = false; return undefined; }
};

const save = (state: PomodoroState): void => {
  try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch { sharedStorage = false; }
};

interface PomodoroStore {
  timer: PomodoroState;
  /** The account the timer belongs to: a timer does not follow a sign-out. */
  owner: string | null;
  claim: (userId: string) => void;
  /** The full screen is showing. The timer keeps running when it is not. */
  fullscreen: boolean;
  /** Which toolbar button has its session popover open: a page's, or a task's by id. */
  popover: string | null;
  start: (taskId: string | null, fullscreen: boolean) => void;
  togglePause: () => void;
  startBreak: () => void;
  /** After a session: the break after focus, the next focus after a break. */
  startNext: () => void;
  end: () => void;
  link: (taskId: string | null) => void;
  setFullscreen: (on: boolean) => void;
  setPopover: (owner: string | null) => void;
  /** Called by the clock: moves a finished session to `done`. */
  poll: () => void;
}

export const usePomodoro = create<PomodoroStore>((set, get) => {
  const current = (): PomodoroState => {
    // Read before acting: a storage event from another tab may still be queued.
    const owner = get().owner;
    const storedOwner = loadOwner();
    return storedOwner === undefined ? get().timer : storedOwner === owner ? load() : idleState();
  };
  const commit = (timer: PomodoroState, extra: Partial<PomodoroStore> = {}) => {
    const storedOwner = loadOwner();
    if (storedOwner !== undefined && storedOwner !== get().owner) return;
    save(timer);
    set({ timer, ...extra });
  };
  return {
    timer: load(),
    owner: loadOwner() ?? null,
    claim: (userId) => {
      const { owner } = get();
      if (owner === userId) return;
      if (owner !== null) {
        const idle = endSession();
        save(idle);
        set({ timer: idle, fullscreen: false, popover: null });
      }
      try { window.localStorage.setItem(OWNER_KEY, userId); } catch { sharedStorage = false; }
      set({ owner: userId });
    },
    fullscreen: false,
    popover: null,
    start: (taskId, fullscreen) => commit(startFocus(current(), taskId, Date.now()), { fullscreen, popover: null }),
    togglePause: () => {
      const timer = current();
      commit(timer.status === 'paused' ? resume(timer, Date.now()) : pause(timer, Date.now()));
    },
    startBreak: () => commit(startBreak(current(), Date.now())),
    startNext: () => {
      const timer = current();
      commit(timer.kind === 'focus' ? startBreak(timer, Date.now()) : startFocus(timer, timer.taskId, Date.now()));
    },
    end: () => commit(endSession(), { fullscreen: false, popover: null }),
    link: (taskId) => commit(linkTask(current(), taskId)),
    setFullscreen: (fullscreen) => set({ fullscreen, popover: null }),
    setPopover: (popover) => set({ popover }),
    poll: () => {
      const storedOwner = loadOwner();
      if (storedOwner !== undefined && storedOwner !== get().owner) return;
      // Read storage before ticking so a queued cross-tab pause or stop wins.
      const stored = storedOwner === undefined ? get().timer : load(0);
      const next = tick(stored, Date.now());
      if (next !== stored) commit(next);
      else if (JSON.stringify(stored) !== JSON.stringify(get().timer)) set({ timer: stored });
    },
  };
});

// The originating tab does not receive its own event. Read current storage
// instead of event.newValue: several events can already be queued.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.storageArea !== window.localStorage || (event.key !== KEY && event.key !== OWNER_KEY && event.key !== null)) return;
    const state = usePomodoro.getState();
    const timer = loadOwner() === state.owner ? load() : idleState();
    usePomodoro.setState({ timer, ...(timer.status === 'idle' ? { fullscreen: false, popover: null } : {}) });
  });
}
