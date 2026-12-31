import { useEffect, useMemo, useRef, useState } from 'react';
import { DateField } from '@/components/DateField';
import { Icon } from '@/components/Icon';
import { ProgressRing } from '@/components/ProgressRing';
import { Select } from '@/components/Select';
import { TaskGroup } from '@/components/TaskGroup';
import { useConfirm } from '@/components/overlays/Confirm';
import { Overlay } from '@/components/overlays/Overlay';
import { markerStyle } from '@/domain/colors';
import { counts, MAX_ACTIVE, MAX_OPEN, progressOf, withGoal, type Goal } from '@/domain/goals';
import { matchesSearch } from '@/domain/search';
import { plainTitle } from '@/domain/markdown';
import { displayTaskContent, toDisplayPriority, type CompletedItem, type Item } from '@/domain/types';
import { useData } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { achieveGoal, deleteGoal, goalBook, readGoalHistory, reopenGoal, saveGoals, settleGoals, tidyGoals, useGoalBook } from '@/store/goals';
import { useStore } from '@/store/store';
import { useGoalRequest } from './GoalMenu';
import { shortDate, useSaved } from './GoalPicker';
import { useGoalText } from './text';
import './goals.css';

const KINDS = ['p', 's', 't'] as const;
type Grouping = 'bySource' | 'byPriority' | 'byDate' | 'byNone';
type Sheet = { goal: Goal; step: 'name' | 'links' | 'manage' };
const blank = (sources: string[] = [], name = ''): Goal => ({ id: crypto.randomUUID(), name, date: '', state: 'active', sources, created: Date.now(), at: 0 });

export function GoalsView({ id, onOpen }: { id?: string; onOpen: (id: string) => void }) {
  const { snapshot, childrenOf } = useData();
  const demo = useStore((s) => s.demo);
  const owner = snapshot.user?.id;
  const { goals } = useGoalBook();
  const { say, locale } = useGoalText();
  const confirm = useConfirm();
  const saved = useSaved();
  const [history, setHistory] = useState<CompletedItem[]>([]);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [grouping, setGrouping] = useState<Grouping>('bySource');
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
    setSheet({ goal: blank([key], items[at] ? '' : (projects[at] ?? sections[at])?.name ?? ''), step: 'name' });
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
  const percent = (done: number, total: number) => total ? Math.floor(done * 100 / total) : 0;
  const close = () => setSheet(null);

  const card = (one: Goal) => {
    const { done, total, status } = progress.get(one.id)!;
    return (
      <button key={one.id} className="goal-card" data-state={one.state} onClick={() => navigate('goals', one.id)}>
        <div><strong>{one.name}</strong><small>{one.achieved ? say('achievedOn', { d: shortDate(one.achieved, locale) }) : shortDate(one.date, locale)}</small></div>
        <div className="goal-bar" data-status={status}><i style={{ width: `${percent(done, total)}%` }} /></div>
        <footer>{one.state === 'active' && <span>{say(status as 'track')}</span>}{say('tasks', { n: done, m: total })} <b>{percent(done, total)} %</b></footer>
      </button>
    );
  };
  const create = <button className="btn primary" disabled={full || limit} onClick={() => setSheet({ goal: blank(), step: 'name' })}><Icon name="plus" size="sm" />{say('create')}</button>;

  const apply = async (draft: Goal) => {
    const next = withGoal({ ...draft, name: draft.name.trim() }, goalBook(useStore.getState().snapshot).goals);
    if (await saved(saveGoals(next))) close();
  };
  const manage = async (one: Goal, action: 'pause' | 'reopen' | 'achieve' | 'delete') => {
    close();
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
      {!goal ? <>
        <div className="goal-head"><h1 className="ptitle">{say('goals')}</h1>{loaded && create}</div>
        {!loaded ? (
          <div className="project-empty goal-empty">
            <svg viewBox="0 0 136 96" className="project-empty-art" aria-hidden="true" fill="none" stroke="var(--border-strong)" strokeWidth="1.7">
              {[38, 26, 14].map((r) => <circle key={r} cx="64" cy="50" r={r} />)}
              <path d="M64 50 105 9m-17 17V13L100 2v12h12l-11 12z" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" /><circle cx="64" cy="50" r="4" fill="var(--accent)" stroke="none" />
            </svg>
            <h2>{say('emptyTitle')}</h2><p>{say('emptyBody')}</p>{create}
          </div>
        ) : <>
          <div className="goal-subhead"><h2>{say('active')} <small>{active.length} / {MAX_ACTIVE}</small></h2></div>
          {(full || limit) && <p className="goal-limit">{say(limit ? 'limitOpen' : 'limitActive')}</p>}
          {active.length ? <div className="goal-cards">{active.map(card)}</div> : <p className="goal-note">{say('noneActive')}</p>}
          {([['paused', paused], ['achieved', achieved]] as const).map(([key, list]) => list.length > 0 && (
            <details className="goal-fold" open key={key}>
              <summary><Icon name="caret" size="sm" />{say(key)} <small>{list.length}</small></summary>
              <div className="goal-cards">{list.map(card)}</div>
            </details>
          ))}
        </>}
      </> : <Detail {...{ goal, onOpen, childrenOf, grouping, setGrouping }} progress={progress.get(goal.id)!} edit={(step) => setSheet({ goal, step })} />}
      {sheet && <GoalSheet key={sheet.goal.id + sheet.step} {...{ sheet, goals, full, limit, apply, manage }} onStep={(goal, step) => setSheet({ goal, step })} onClose={close} />}
    </div>
  );
}

function Detail({ goal, progress, grouping, setGrouping, onOpen, childrenOf, edit }: {
  goal: Goal; progress: ReturnType<typeof progressOf>; grouping: Grouping; setGrouping: (to: Grouping) => void;
  onOpen: (id: string) => void; childrenOf: (id: string) => Item[]; edit: (step: Sheet['step']) => void;
}) {
  const { snapshot } = useData();
  const { say, locale } = useGoalText();
  const { open, recurring, done, total, status } = progress;
  const order = (item: Item) => grouping === 'byPriority' ? toDisplayPriority(item.priority) : grouping === 'byDate' ? item.due?.date ?? '~' : 0;
  const groups = new Map<string, Item[]>();
  for (const item of [...open].sort((a, b) => order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : a.child_order - b.child_order)) {
    const key = grouping === 'bySource' ? snapshot.sections[item.section_id ?? '']?.name || snapshot.projects[item.project_id]?.name || ''
      : grouping === 'byPriority' ? `P${toDisplayPriority(item.priority)}`
        : grouping === 'byDate' ? shortDate(item.due?.date ?? '', locale) || say('noDate') : say('picked');
    groups.set(key, [...groups.get(key) ?? [], item]);
  }
  return <>
    <button className="goal-back" onClick={() => navigate('goals')}><Icon name="arrow-left" size="sm" /> {say('goals')}</button>
    <div className="goal-head"><h1 className="ptitle">{goal.name}</h1><button className="btn" onClick={() => edit('manage')}><Icon name="more" size="sm" />{say('manage')}</button></div>
    <div className="goal-progress" data-status={status}>
      <ProgressRing done={done} total={total || 1} />
      <div><strong>{say('done', { n: done, m: total })}</strong><small>{say(status)}{goal.state !== 'achieved' && <> · <Links goal={goal} edit={() => edit('links')} /></>}</small></div>
      <div><small>{goal.achieved ? say('achieved') : say('target')}</small><strong>{shortDate(goal.achieved ?? goal.date, locale) || say('noDate')}</strong></div>
    </div>
    {goal.state !== 'achieved' && <>
      <div className="goal-subhead"><h2>{say('remaining')} <small>{open.length}</small></h2>
        <Select variant="chip" ariaLabel={say('group')} value={grouping} onChange={(value) => setGrouping(value as Grouping)}
          options={(['bySource', 'byPriority', 'byDate', 'byNone'] as const).map((value) => ({ value, label: say(value) }))} /></div>
      {[...groups].map(([key, items]) => <TaskGroup key={key} title={key} items={items} childrenOf={childrenOf} onOpen={onOpen} showProject />)}
      {recurring.length > 0 && <TaskGroup title={say('recurring')} items={recurring} childrenOf={childrenOf} onOpen={onOpen} showProject />}
      {!open.length && goal.sources.length > 0 && <p className="goal-note">{say('nothing')}</p>}
    </>}
  </>;
}

/** What a goal counts, out of the way: whole on hover, or on a tap. */
function Links({ goal, edit }: { goal: Goal; edit: () => void }) {
  const { snapshot } = useData();
  const { say } = useGoalText();
  const [open, show] = useState(false);
  const delay = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(delay.current), []);
  const links = goal.sources.filter((key) => key[0] !== 'x');
  if (!links.length) return <button className="goal-more" onClick={edit}>{say('addTasks')}</button>;
  const total = (kinds: string) => links.filter((key) => kinds.includes(key[0])).length;
  const summary = ([['p', 'nProjects'], ['s', 'nSections'], ['td', 'nTasks']] as const)
    .map(([kinds, key]) => total(kinds) && say(key, { n: total(kinds) })).filter(Boolean).join(', ');
  const label = (key: string) => {
    const id = key.slice(2);
    const task = snapshot.items[id];
    return snapshot.projects[id]?.name ?? snapshot.sections[id]?.name ?? (task ? plainTitle(displayTaskContent(task)) : say('gone'));
  };
  return (
    <span className="goal-links"
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') { clearTimeout(delay.current); show(true); } }}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse') delay.current = setTimeout(() => show(false), 150); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) show(false); }}
      onKeyDown={(event) => { if (event.key === 'Escape') show(false); }}
    >
      <button className="goal-more" aria-expanded={open} onClick={() => show(true)}>{summary}</button>
      {open && <div className="popover" tabIndex={-1}>
        {links.slice(0, 8).map((key) => <span key={key}><Icon name={key[0] === 'p' ? 'project' : key[0] === 's' ? 'section' : 'check'} size="sm" />{label(key)}</span>)}
        {links.length > 8 && <span>+ {links.length - 8}</span>}
        <hr /><button className="opt" onClick={() => { show(false); edit(); }}><span><Icon name="edit" size="sm" />{say('editLinks')}</span></button>
      </div>}
    </span>
  );
}

function GoalSheet({ sheet, goals, full, limit, apply, manage, onStep, onClose }: {
  sheet: Sheet; goals: Goal[]; full: boolean; limit: boolean;
  apply: (goal: Goal) => Promise<void>; manage: (goal: Goal, action: 'pause' | 'reopen' | 'achieve' | 'delete') => Promise<void>;
  onStep: (goal: Goal, step: Sheet['step']) => void; onClose: () => void;
}) {
  const { snapshot } = useData();
  const { say } = useGoalText();
  const [draft, setDraft] = useState(sheet.goal);
  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const { step } = sheet;
  const known = goals.some((other) => other.id === draft.id);
  const named = draft.name.trim();

  const choices = useMemo(() => {
    const projects = Object.values(snapshot.projects).filter((p) => !p.is_archived && !p.is_folder && !p.is_deleted);
    const live = new Set(projects.map((p) => p.id));
    return [
      projects.map((p) => ({ key: `p:${p.id}`, name: p.name, where: '', color: p.color })),
      Object.values(snapshot.sections).filter((s) => !s.is_deleted && !s.is_archived && live.has(s.project_id))
        .map((s) => ({ key: `s:${s.id}`, name: s.name, where: snapshot.projects[s.project_id].name, color: snapshot.projects[s.project_id].color })),
      Object.values(snapshot.items).filter((item) => counts(item) && !item.checked && live.has(item.project_id))
        .map((item) => {
          // A subtask says whose it is: its own words are rarely enough.
          const parent = snapshot.items[item.parent_id ?? ''];
          const where = [parent && plainTitle(displayTaskContent(parent)), snapshot.projects[item.project_id].name].filter(Boolean).join(' · ');
          return { key: `t:${item.id}`, name: plainTitle(displayTaskContent(item)), where, color: '' };
        }),
    ];
  }, [snapshot]);
  const matches = step === 'links' ? choices[tab].filter((one) => matchesSearch(`${one.name} ${one.where}`, search)) : [];
  // The chosen ones first: on a long account they would be lost in the list.
  const listed = [...matches.filter((one) => sheet.goal.sources.includes(one.key)), ...matches.filter((one) => !sheet.goal.sources.includes(one.key))].slice(0, 200);
  const left = useMemo(() => step === 'links' ? progressOf(draft, withGoal(draft, goals), snapshot, { now: new Date() }).open.length : 0, [step, draft, goals, snapshot]);
  const submit = async () => {
    if (!named || saving) return;
    if (step === 'name') { onStep(draft, 'links'); return; }
    setSaving(true);
    await apply(draft);
    setSaving(false);
  };
  const line = (icon: 'edit' | 'clock' | 'reset' | 'check' | 'trash', label: string, run: () => void, disabled = false) => (
    <button className={`opt${icon === 'trash' ? ' danger' : ''}`} disabled={disabled} onClick={run}><span><Icon name={icon} size="sm" />{label}</span></button>
  );
  const goal = sheet.goal;
  return (
    <Overlay open onClose={onClose} label={say(known ? 'edit' : 'create')} size="sm">
      <div className="sheet-head centered"><h2>{step !== 'name' && named ? draft.name : say(known ? 'edit' : 'create')}</h2><button className="iconbtn" aria-label={say('close')} onClick={onClose}><Icon name="close" /></button></div>
      {step === 'manage' ? (
        <div className="sheet-body goal-manage">
          {goal.state !== 'achieved' && line('edit', say('edit'), () => onStep(goal, 'name'))}
          {goal.state === 'active' ? line('clock', say('pause'), () => void manage(goal, 'pause'))
            : line('reset', say(full ? 'reopenFull' : 'reopen'), () => void manage(goal, 'reopen'), full || (limit && goal.state === 'achieved'))}
          {goal.state !== 'achieved' && line('check', say('achieve'), () => void manage(goal, 'achieve'))}
          {line('trash', say('remove'), () => void manage(goal, 'delete'))}
        </div>
      ) : <>
        <div className="sheet-body goal-form">
          {step === 'name' ? <>
            <div className="pcx goal-title"><span className="pcx-icon static"><Icon name="goal" /></span><div className="pcx-main">
              <input className="pcx-name" data-autofocus maxLength={100} value={draft.name} aria-label={say('title')} placeholder={say('example')}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })} onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) void submit(); }} />
            </div></div>
            <div className="pjrows"><div className="pjrow"><span>{say('target')}</span>
              <DateField value={draft.date} onChange={(date) => setDraft({ ...draft, date: date.slice(0, 10) })} label={say('target')} placeholder={say('optional')} icon="calendar" /></div></div>
          </> : <>
            <div className="segmented goal-tabs" role="group" aria-label={say('content')}>
              {(['projects', 'sections', 'picked'] as const).map((key, i) => {
                const chosen = draft.sources.filter((one) => one[0] === KINDS[i]).length;
                return <button key={key} type="button" aria-pressed={tab === i} onClick={() => { setTab(i); setSearch(''); }}><small>{say(key)}{chosen ? ` · ${chosen}` : ''}</small></button>;
              })}
            </div>
            <div className="goal-search"><Icon name="search" size="sm" /><input data-autofocus type="search" value={search} onChange={(event) => setSearch(event.target.value)}
              placeholder={say((['findProject', 'findSection', 'findTask'] as const)[tab])} aria-label={say((['findProject', 'findSection', 'findTask'] as const)[tab])} /></div>
            <div className="goal-list">
              {listed.map(({ key, name, where, color }) => {
                const on = draft.sources.includes(key);
                const other = goals.find((one) => one.id !== draft.id && one.state !== 'achieved' && one.sources.includes(key));
                const about = [where, other && say(on ? 'leaves' : 'inside', { g: other.name })].filter(Boolean).join(' · ');
                return (
                  <button key={key} type="button" role="checkbox" aria-checked={on} onClick={() => setDraft({ ...draft, sources: on ? draft.sources.filter((one) => one !== key) : [...draft.sources, key] })}>
                    {tab === 2 ? <Icon name="check" size="sm" /> : <span className="hash" style={markerStyle(color)}>#</span>}
                    <span><b>{name}</b>{about && <small>{about}</small>}</span><i>{on && <Icon name="check" size="sm" />}</i>
                  </button>
                );
              })}
              {!matches.length && <p>{say('noMatch')}</p>}
              {matches.length > listed.length && <p>+ {matches.length - listed.length}</p>}
            </div>
          </>}
        </div>
        <div className="sheet-foot goal-foot">
          <small>{step === 'links' && (draft.sources.length ? say('count', { n: left }) + (draft.sources.some((key) => key[0] !== 't' && key[0] !== 'd') ? say('future') : '') : say('later'))}</small>
          <button className="btn quiet" onClick={() => step === 'links' ? onStep(draft, 'name') : onClose()}>{say(step === 'links' ? 'back' : 'cancel')}</button>
          <button className="btn primary" disabled={!named || saving} onClick={() => void submit()}>{say(step === 'name' ? 'next' : known ? 'save' : 'add')}</button>
        </div>
      </>}
    </Overlay>
  );
}
