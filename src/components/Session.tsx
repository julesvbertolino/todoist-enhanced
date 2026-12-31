import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { addDays } from 'date-fns';
import { HugeiconsIcon } from '@hugeicons/react';
import { FocusPointIcon } from '@hugeicons/core-free-icons';
import { useStore } from '@/store/store';
import { usePomodoro } from '@/store/pomodoro';
import { usePomodoroNow } from '@/hooks/usePomodoroClock';
import { useData } from '@/hooks/useData';
import { useT } from '@/hooks/useT';
import { dueForDate } from '@/domain/recurrence';
import { displayMsAt, formatClock } from '@/domain/pomodoro';
import { effectiveEstimate, formatDuration } from '@/domain/estimates';
import { plainTitle } from '@/domain/markdown';
import { displayTaskContent, isUncompletable, type Item } from '@/domain/types';
import { isOverdue, toApiDate } from '@/domain/dates';
import { Icon } from '@/components/Icon';
import { TaskPanel } from '@/components/overlays/PomodoroFocus';
import { PomodoroActionIcon } from '@/components/PomodoroActionIcon';

type Action = 'done' | 'later' | 'skip' | 'undo';
interface Queue {
  open: boolean;
  ids: string[];
  /** Passed once: the task went to the end. A second pass sets it aside. */
  skips: string[];
  done: number;
  later: number;
  /** Every task it was ever given, so none comes back once dealt with. */
  seen: string[];
  /** The page it was started from: another page starts its own. */
  page?: string;
  /** The account it was started on; another account never sees it. */
  owner?: string;
}
const EMPTY: Queue = { open: false, ids: [], skips: [], done: 0, later: 0, seen: [] };
const KEYS: Record<string, Action> = { e: 'done', t: 'later', arrowright: 'skip', z: 'undo' };
const useQueue = create<Queue>(() => EMPTY);
const update = useQueue.setState;

/** What is left of a queue: a task can be completed or deleted elsewhere. */
const remaining = (ids: string[], items: Record<string, Item>) =>
  ids.map((id) => items[id]).filter((task) => task && !task.checked && !task.is_deleted);

/** The tasks in the order the page shows them, whatever its layout. */
function asShown(ids: string[]) {
  const rows = Array.from(document.querySelectorAll<HTMLElement>('.screen.active [data-task-id]'), (row) => row.dataset.taskId!);
  const place = (id: string) => { const at = rows.indexOf(id); return at < 0 ? rows.length : at; };
  return ids.map((id) => ({ id, at: place(id) })).sort((a, b) => a.at - b.at).map(({ id }) => id);
}

/** Starts the queue from the tasks on the page, or takes it up again (#538). */
export function Launch({ items, page }: { items: Item[]; page?: string }) {
  const { t } = useT();
  const { snapshot } = useData();
  const user = snapshot.user?.id;
  const queue = useQueue();
  const left = page !== undefined && queue.page === page ? remaining(queue.ids, snapshot.items).length : 0;
  // Someone else's task is not yours to work through.
  const valid = items.filter((item) => !item.checked && !item.projection && !isUncompletable(item)
    && (!item.responsible_uid || item.responsible_uid === user));
  if (!valid.length && !left) return null;
  const begin = () => {
    const from = left ? queue : EMPTY;
    const fresh = asShown([...new Set(valid.map((item) => item.id))].filter((id) => !from.seen.includes(id)));
    if (!page) useStore.getState().closeSidePanel('time');
    update({ ...from, owner: user, page, open: true, ids: [...from.ids, ...fresh], seen: [...from.seen, ...fresh] });
  };
  const label = t(page ? 'pomodoro.focus' : 'session.startQueue');
  const progress = left ? t('session.left', { left, total: queue.seen.length }) : undefined;
  return (
    <button aria-label={progress ? `${label}, ${progress}` : label} title={progress} className={`btn ast-launch${page ? '' : ' primary'}`} onClick={begin}>
      <HugeiconsIcon icon={FocusPointIcon} size={16} /><span>{label}</span>{left > 0 && <b>{left}</b>}
    </button>
  );
}

/** One task at a time, with the Pomodoro beside it and the queue behind it. */
export function Session() {
  const { t, locale } = useT();
  const queue = useQueue();
  const dialog = useRef<HTMLDialogElement>(null);
  const [list, setList] = useState(false);
  const [previous, setPrevious] = useState<{ queue: Queue; revert: () => Promise<void> } | null>(null);
  const { snapshot, childrenOf } = useData();
  const timer = usePomodoro((s) => s.timer);
  const now = usePomodoroNow();
  const pomodoro = usePomodoro.getState();
  const user = snapshot.user?.id;

  useEffect(() => {
    if (queue.owner && queue.owner !== user) { update(EMPTY); setPrevious(null); }
  }, [queue.owner, user]);

  const rows = remaining(queue.ids, snapshot.items);
  const [item, ...rest] = rows;
  const minutesOf = (task: Item) => effectiveEstimate(task, childrenOf).minutes;
  const linked = !!item && timer.taskId === item.id && timer.status !== 'idle';
  const running = linked && timer.status === 'running';

  const leave = () => {
    if (running) pomodoro.togglePause();
    update({ open: false });
    setList(false);
  };

  const act = (action: Action) => {
    if (action === 'undo') {
      if (!previous) return;
      if (linked) pomodoro.end();
      void previous.revert();
      update(previous.queue);
      setPrevious(null);
      return;
    }
    if (!item) return;
    if (linked) pomodoro.end();
    const store = useStore.getState;
    const known = new Set(store().undoStack.map((entry) => entry.id));
    const step = () => store().undoStack.find((entry) => !known.has(entry.id));
    const completed = action === 'done' ? store().toggleTask(item.id) : undefined;
    setPrevious({
      queue,
      revert: async () => {
        if (action === 'later') await store().updateTask(item.id, { due: item.due ?? null });
        if (action !== 'done') return;
        // A repeating task records its undo step a moment after the click.
        if (!step()) await completed;
        const entry = step();
        if (entry) await store().consumeUndo(entry.id);
      },
    });
    if (action === 'later') {
      void store().updateTask(item.id, { due: dueForDate(item.due, toApiDate(addDays(new Date(), 1)), locale) });
    }
    const ids = rest.map((task) => task.id);
    const skip = action === 'skip';
    if (skip && !queue.skips.includes(item.id)) ids.push(item.id);
    update({
      ids,
      done: queue.done + Number(action === 'done'),
      later: queue.later + Number(action === 'later'),
      skips: skip ? [...queue.skips, item.id] : queue.skips,
    });
    dialog.current?.querySelector('.ast-work')?.scrollTo(0, 0);
  };

  useEffect(() => {
    if (!queue.open) { setPrevious(null); return; }
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, [queue.open]);

  useEffect(() => {
    if (!queue.open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.altKey || event.ctrlKey) return;
      if ((event.target as HTMLElement).closest('input,textarea,[contenteditable=true]')) return;
      const action = KEYS[event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      act(action);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (!queue.open) return null;
  const minutes = item ? minutesOf(item) : null;
  const tone = item && isOverdue(item) ? ' late' : minutes != null && minutes <= 5 ? ' quick' : '';
  const finished = timer.status === 'done';

  return (
    <dialog ref={dialog} className={`pomo-fs linked ast-session${tone}`} aria-label={t('pomodoro.focus')} onCancel={(event) => { event.preventDefault(); leave(); }}>
      <header>
        <span><HugeiconsIcon icon={FocusPointIcon} size={16} />{t('pomodoro.focus')}</span>
        <button onClick={leave}>{t('session.leave')} <Icon name="close" size="sm" /></button>
      </header>
      {item ? (
        <div className="ast-work" data-long={(item.description?.length ?? 0) > 250 || undefined}>
          <div className="pomo-fs-timer">
            <div className="pomo-fs-digits">{linked ? formatClock(displayMsAt(timer, now)) : '25:00'}</div>
            <span className="pomo-fs-phase">{t(running ? 'session.running' : linked && timer.status === 'paused' ? 'pomodoro.phase.paused' : 'pomodoro.title')}</span>
            <div className="pomo-fs-controls">
              <button className="btn" onClick={() => (!linked ? pomodoro.start(item.id, false) : finished ? pomodoro.startNext() : pomodoro.togglePause())}>
                <PomodoroActionIcon play={!running} size={15} />
                {t(!linked ? 'session.start' : running ? 'pomodoro.pause' : finished ? 'session.next' : 'pomodoro.resume')}
              </button>
              {linked && <button className="btn" onClick={pomodoro.end}>{t('session.reset')}</button>}
            </div>
          </div>
          <div className="ast-deck">
            <div className="ast-card" onClickCapture={(event) => {
              const target = event.target as HTMLElement;
              if (target.closest('.pomo-fs-titlerow .check')) { event.stopPropagation(); act('done'); }
              if (target.closest('.pomo-fs-open')) leave();
            }}>
              <TaskPanel queue key={item.id} item={item} />
              <div className="ast-actions">
                <button className="btn quiet" onClick={() => act('later')}>{t('date.tomorrow')} <kbd>T</kbd></button>
                <button className="btn quiet" onClick={() => act('skip')}>{t(queue.skips.includes(item.id) ? 'session.aside' : 'session.skip')} <kbd>→</kbd></button>
                <button className="btn quiet ast-done" onClick={() => act('done')}><Icon name="check" size="sm" />{t('session.complete')} <kbd>E</kbd></button>
              </div>
            </div>
            {rest.length > 0 && (
              <button className="ast-next" aria-expanded={list} onClick={() => setList(!list)}>
                <Icon name="list-ordered" size="sm" />
                <span>{list ? t('session.hideQueue') : plainTitle(displayTaskContent(rest[0]))}</span>
                <b>+{rest.length}</b><Icon name="caret" size="sm" />
              </button>
            )}
            {list && rest.length > 0 && (
              <ol className="ast-queue">
                {rest.map((task) => {
                  const estimate = minutesOf(task);
                  return <li key={task.id}><span>{plainTitle(displayTaskContent(task))}</span><small>{estimate ? formatDuration(estimate, locale) : '—'}</small></li>;
                })}
              </ol>
            )}
          </div>
        </div>
      ) : (
        <div className="ast-end">
          <Icon name="check" />
          <h1>{t('session.finished')}</h1>
          <p>{t('session.summary', { done: queue.done, later: queue.later, aside: queue.seen.length - queue.done - queue.later })}</p>
          <button className="btn primary" onClick={leave}>{t('section.moveBack')}</button>
        </div>
      )}
      <footer>
        <button disabled={!previous} onClick={() => act('undo')}><Icon name="reset" size="sm" /> {t('common.undo')} <kbd>Z</kbd></button>
        <span>{t('session.left', { left: rows.length, total: queue.seen.length })}</span>
      </footer>
    </dialog>
  );
}
