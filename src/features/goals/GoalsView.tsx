import { useEffect, useMemo, useState } from 'react';
import { DateField } from '@/components/DateField';
import { DisplayMenu } from '@/components/DisplayMenu';
import { EditableTitle } from '@/components/EditableTitle';
import { Icon } from '@/components/Icon';
import { ModeSurface } from '@/components/ModeSurface';
import { PageMenu, type PageMenuItem } from '@/components/PageMenu';
import { TaskGroup } from '@/components/TaskGroup';
import { SubtaskSortProvider, SubtasksProvider } from '@/components/TaskRow';
import { useConfirm } from '@/components/overlays/Confirm';
import { MAX_ACTIVE, MAX_OPEN, progressOf, withGoal, type Goal, type GoalStatus, type Progress } from '@/domain/goals';
import type { CompletedItem, DisplayMode, GroupKey, Item } from '@/domain/types';
import { useData } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { useT } from '@/hooks/useT';
import { achieveGoal, deleteGoal, goalBook, readGoalHistory, reopenGoal, saveGoals, settleGoals, tidyGoals, useGoalBook } from '@/store/goals';
import { viewPrefs } from '@/store/prefs';
import { applyFilters } from '@/store/selectors';
import { useStore } from '@/store/store';
import { useGoalRequest } from './GoalMenu';
import { useGoalDate, useSaved } from './GoalPicker';
import { GoalSheet } from './GoalSheet';
import { useGoalText } from './text';
import './goals.css';

/** One set of Display choices for every goal, as for every tag of a kind. */
const VIEW = 'goals';
const MODES: DisplayMode[] = ['list', 'board', 'table'];
const GROUPS: GroupKey[] = ['none', 'project', 'section', 'priority', 'assignee', 'label', 'scheduled', 'estimate'];
const blank = (sources: string[] = [], name = ''): Goal => ({ id: crypto.randomUUID(), name, date: '', state: 'active', sources, created: Date.now(), at: 0 });
type Action = 'pause' | 'reopen' | 'achieve' | 'delete';

export function GoalsView({ id, onOpen }: { id?: string; onOpen: (id: string) => void }) {
  const { snapshot, childrenOf } = useData();
  const demo = useStore((s) => s.demo);
  const owner = snapshot.user?.id;
  const { goals } = useGoalBook();
  const { say } = useGoalText();
  const day = useGoalDate();
  const confirm = useConfirm();
  const saved = useSaved();
  const [history, setHistory] = useState<CompletedItem[]>([]);
  const [sheet, setSheet] = useState<Goal | null>(null);
  const loaded = goals.length > 0;

  /* Once per visit, never on a render or a sync: see readGoalHistory. */
  useEffect(() => {
    let left = false;
    if (loaded) void readGoalHistory().then(async (done) => {
      if (left) return;
      setHistory(done);
      await settleGoals(done);
      await tidyGoals();
    });
    return () => { left = true; };
  }, [owner, loaded]);

  useEffect(() => {
    const key = useGoalRequest.getState().starting;
    if (!key) return;
    useGoalRequest.setState({ starting: null });
    const { items, projects, sections } = useStore.getState().snapshot;
    const at = key.slice(2);
    setSheet(blank([key], items[at] ? '' : (projects[at] ?? sections[at])?.name ?? ''));
  }, []);

  const recent = useMemo(() => {
    const since = Date.now() - 14 * 86_400_000;
    return history.filter((item) => Date.parse(item.completed_at) >= since);
  }, [history]);
  const progress = useMemo(() => {
    const now = new Date();
    return new Map(goals.map((goal) => [goal.id, progressOf(goal, goals, snapshot, { now, demo, recent })]));
  }, [goals, snapshot, demo, recent]);

  const goal = id ? goals.find((other) => other.id === id) : undefined;
  const of = (state: Goal['state']) => goals.filter((other) => other.state === state);
  const active = of('active'), paused = of('paused'), achieved = of('achieved').reverse();
  const full = active.length >= MAX_ACTIVE;
  const limit = active.length + paused.length >= MAX_OPEN;

  const card = (one: Goal) => {
    const { done, total, status } = progress.get(one.id)!;
    return (
      <button key={one.id} className="goal-card" data-state={one.state} onClick={() => navigate('goals', one.id)}>
        <Bar done={done} total={total} status={status} />
        <strong>{one.name}</strong>
        <span className="goal-facts">
          {one.achieved ? <span>{say('achievedOn', { d: day(one.achieved) })}</span>
            : one.date && <span className="goal-deadline"><Icon name="deadline" size="sm" />{day(one.date)}</span>}
          {one.state === 'active' && total > 0 && <Status status={status} />}
          {total > 0 ? <span className="goal-count">{say('tasks', { n: done, m: total })}</span> : <span>{say('nothingYet')}</span>}
        </span>
      </button>
    );
  };
  const start = () => setSheet(blank());

  const save = async (draft: Goal) => {
    const next = withGoal({ ...draft, name: draft.name.trim().slice(0, 100) }, goalBook(useStore.getState().snapshot).goals);
    return saved(saveGoals(next));
  };
  const act = async (one: Goal, action: Action) => {
    if (action === 'delete') {
      if (!await confirm({ title: say('removeTitle', { g: one.name }), body: say('removeBody'), confirmLabel: say('removeConfirm'), destructive: true })) return;
      await deleteGoal(one);
      navigate('goals');
      return;
    }
    const done = action === 'achieve' ? await saved(achieveGoal(one), 'achievedFull')
      : await saved(one.state === 'achieved' ? reopenGoal(one) : saveGoals([{ ...one, state: action === 'pause' ? 'paused' : 'active' }]));
    if (done) navigate('goals');
  };

  return (
    <div className="page goals">
      {goal ? (
        <Detail {...{ goal, onOpen, childrenOf }} progress={progress.get(goal.id)!} blocked={full || (limit && goal.state === 'achieved')}
          onSave={(next) => void save(next)} onEdit={() => setSheet(goal)} onAct={(action) => void act(goal, action)} />
      ) : <>
        <div className="phead">
          <div className="phead-text"><h1 className="ptitle">
            <span className="ptitle-mark static" aria-hidden="true"><span className="hash goal-mark"><Icon name="goal" /></span></span>{say('goals')}
          </h1></div>
          {loaded && <div className="pactions">
            <button className="btn accent" aria-label={say('create')} disabled={full || limit} onClick={start}><Icon name="plus" /><span className="tb-label">{say('create')}</span></button>
          </div>}
        </div>
        {!loaded ? (
          <div className="project-empty goal-empty">
            <svg viewBox="0 0 136 96" className="project-empty-art" aria-hidden="true" fill="none" stroke="var(--border-strong)" strokeWidth="1.7">
              {[38, 26, 14].map((r) => <circle key={r} cx="64" cy="50" r={r} />)}
              <path d="M64 50 105 9m-17 17V13L100 2v12h12l-11 12z" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" /><circle cx="64" cy="50" r="4" fill="var(--accent)" stroke="none" />
            </svg>
            <h2>{say('emptyTitle')}</h2><p>{say('emptyBody')}</p>
            <button className="btn primary" onClick={start}><Icon name="plus" size="sm" />{say('create')}</button>
          </div>
        ) : <>
          <h2 className="goal-label">{say('active')} <small>{active.length} / {MAX_ACTIVE}</small></h2>
          {(full || limit) && <p className="goal-note">{say(limit ? 'limitOpen' : 'limitActive')}</p>}
          {active.length ? <div className="goal-cards">{active.map(card)}</div> : <p className="goal-note">{say('noneActive')}</p>}
          {([['paused', paused], ['achieved', achieved]] as const).map(([key, list]) => list.length > 0 && (
            <details className="goal-fold" open key={key}>
              <summary className="goal-label"><Icon name="caret" size="sm" />{say(key)} <small>{list.length}</small></summary>
              <div className="goal-cards">{list.map(card)}</div>
            </details>
          ))}
        </>}
      </>}
      {sheet && <GoalSheet key={sheet.id} goal={sheet} goals={goals} onSave={save} onClose={() => setSheet(null)} />}
    </div>
  );
}

function Bar({ done, total, status }: { done: number; total: number; status: GoalStatus }) {
  return <span className="goal-bar" data-status={status}><i style={{ width: `${total ? done * 100 / total : 0}%` }} /></span>;
}
function Status({ status }: { status: GoalStatus }) {
  const { say } = useGoalText();
  return <span className="goal-status" data-status={status}>{say(status)}</span>;
}

/**
 * One goal: its name, one line of facts, its bar, then its tasks, shown the way
 * Display says like on any other page. What it counts is in Edit goal, and its
 * status is said only when there is something to do about it.
 */
function Detail({ goal, progress, blocked, onOpen, childrenOf, onSave, onEdit, onAct }: {
  goal: Goal; progress: Progress; blocked: boolean; onOpen: (id: string) => void; childrenOf: (id: string) => Item[];
  onSave: (goal: Goal) => void; onEdit: () => void; onAct: (action: Action) => void;
}) {
  const { snapshot } = useData();
  const { t } = useT();
  const { say } = useGoalText();
  const day = useGoalDate();
  const prefs = useStore((s) => s.prefs);
  const view = viewPrefs(prefs, VIEW);
  const mode = MODES.includes(view.mode) ? view.mode : 'list';
  const group = GROUPS.includes(view.group) ? view.group : 'project';
  const { open, recurring, done, total, status } = progress;
  const shown = useMemo(() => applyFilters(open, view.filters, snapshot, childrenOf), [open, view.filters, snapshot, childrenOf]);
  const closed = goal.state === 'achieved';
  const linked = goal.sources.some((key) => key[0] !== 'x');
  const menu: PageMenuItem[] = [
    ...(closed ? [] : [{ key: 'edit', icon: 'edit' as const, label: say('edit'), onPick: onEdit }]),
    goal.state === 'active' ? { key: 'pause', icon: 'pause', label: say('pause'), onPick: () => onAct('pause') }
      : { key: 'reopen', icon: 'reset', label: say(blocked ? 'reopenFull' : 'reopen'), disabled: blocked, onPick: () => onAct('reopen') },
    ...(closed ? [] : [{ key: 'achieve', icon: 'check' as const, label: say('achieve'), onPick: () => onAct('achieve') }]),
    { key: 'delete', icon: 'trash', label: say('remove'), danger: true, onPick: () => onAct('delete') },
  ];
  return (
    <SubtasksProvider value={view.filters.showSubtasks}><SubtaskSortProvider value={view.sort}>
      <button className="goal-back" onClick={() => navigate('goals')}><Icon name="arrow-left" size="sm" />{say('goals')}</button>
      <div className="phead">
        <div className="phead-text"><h1 className="ptitle">
          {closed ? goal.name : <EditableTitle value={goal.name} label={say('title')} onCommit={(name) => onSave({ ...goal, name })} />}
        </h1></div>
        <div className="pactions">
          {open.length > 0 && <DisplayMenu viewKey={VIEW} modes={MODES} groups={GROUPS} pageItems={open} />}
          <PageMenu items={menu} label={say('manage')} />
        </div>
      </div>
      <div className="goal-facts goal-summary">
        {total > 0 && <span>{say('tasks', { n: done, m: total })}</span>}
        {goal.achieved ? <span>{say('achievedOn', { d: day(goal.achieved) })}</span> : goal.date && (
          <span className="goal-deadline"><DateField value={goal.date} icon="deadline" label={t('detail.deadline')} onChange={(date) => onSave({ ...goal, date: date.slice(0, 10) })} /></span>
        )}
        {(status === 'attention' || status === 'paused') && total > 0 && <Status status={status} />}
      </div>
      {total > 0 && <Bar done={done} total={total} status={status} />}
      {closed ? null : !linked ? (
        <div className="goal-rest"><p>{say('nothingYet')}</p><button className="btn accent" onClick={onEdit}><Icon name="plus" />{say('addTasks')}</button></div>
      ) : open.length === 0 ? (
        <div className="goal-rest"><p>{say('nothing')}</p>{total > 0 && <button className="btn accent" onClick={() => onAct('achieve')}><Icon name="check" />{say('achieve')}</button>}</div>
      ) : shown.length === 0 ? (
        // Display hides them all: a blank page would read as nothing left to do.
        <div className="goal-rest"><p>{t('empty.filter.title')}</p></div>
      ) : (
        <ModeSurface items={shown} childrenOf={childrenOf} mode={mode} group={group} sort={view.sort} viewKey={VIEW} onOpen={onOpen} showProject={group !== 'project'} />
      )}
      {!closed && recurring.length > 0 && <TaskGroup title={say('recurring')} items={recurring} childrenOf={childrenOf} onOpen={onOpen} defaultCollapsed />}
    </SubtaskSortProvider></SubtasksProvider>
  );
}
