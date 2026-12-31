import { useMemo, useState } from 'react';
import { DateField } from '@/components/DateField';
import { Icon } from '@/components/Icon';
import { ProjectIcon } from '@/components/ProjectIcon';
import { Overlay } from '@/components/overlays/Overlay';
import { markerStyle } from '@/domain/colors';
import { counts, progressOf, withGoal, type Goal } from '@/domain/goals';
import { plainTitle } from '@/domain/markdown';
import { projectIconOf } from '@/domain/projectIcons';
import { matchesSearch } from '@/domain/search';
import { displayTaskContent, type Project } from '@/domain/types';
import { useData } from '@/hooks/useData';
import { useT } from '@/hooks/useT';
import { projectRanks } from '@/store/selectors';
import { useStore } from '@/store/store';
import { useGoalText } from './text';

/** Rows drawn per kind: past that, a search is quicker than a scroll. */
const SHOWN = 40;
const CHIPS = 6;
interface Choice { key: string; name: string; where: string; project: Project }

/** A goal made or changed, in one step: its name, its deadline, what counts. */
export function GoalSheet({ goal, goals, onSave, onClose }: {
  goal: Goal; goals: Goal[]; onSave: (goal: Goal) => Promise<boolean>; onClose: () => void;
}) {
  const { snapshot } = useData();
  const { t } = useT();
  const { say } = useGoalText();
  const workspaceOrder = useStore((s) => s.prefs.workspaceOrder);
  const [draft, setDraft] = useState(goal);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [all, setAll] = useState(false);
  const known = goals.some((other) => other.id === goal.id);
  const ready = draft.name.trim() !== '' && !saving;

  const choices = useMemo(() => {
    const ranks = projectRanks(snapshot, workspaceOrder);
    const rank = (one: Choice) => ranks.get(one.project.id) ?? Number.MAX_SAFE_INTEGER;
    const live = (id: string) => {
      const project = snapshot.projects[id];
      return project && !project.is_archived && !project.is_folder && !project.is_deleted ? project : undefined;
    };
    const make = (key: string, name: string, id: string, where = ''): Choice[] => {
      const project = live(id);
      return project ? [{ key, name, where, project }] : [];
    };
    return {
      projects: Object.values(snapshot.projects).flatMap((one) => make(`p:${one.id}`, one.name, one.id)).sort((a, b) => rank(a) - rank(b)),
      sections: Object.values(snapshot.sections).filter((one) => !one.is_deleted && !one.is_archived)
        .flatMap((one) => make(`s:${one.id}`, one.name, one.project_id, snapshot.projects[one.project_id]?.name)).sort((a, b) => rank(a) - rank(b)),
      picked: Object.values(snapshot.items).filter((item) => counts(item) && !item.checked).flatMap((item) => {
        // A subtask says whose it is: its own words are rarely enough.
        const parent = snapshot.items[item.parent_id ?? ''];
        const where = [parent && plainTitle(displayTaskContent(parent)), snapshot.projects[item.project_id]?.name].filter(Boolean).join(' · ');
        return make(`t:${item.id}`, plainTitle(displayTaskContent(item)), item.project_id, where);
      }),
    };
  }, [snapshot, workspaceOrder]);
  const named = useMemo(() => new Map(Object.values(choices).flat().map((one) => [one.key, one])), [choices]);

  const query = search.trim();
  // Projects answer most goals, so they are there at once; the rest comes with a search.
  const groups = (['projects', 'sections', 'picked'] as const).map((kind) => ({
    kind, found: kind === 'projects' && !query ? choices.projects : query ? choices[kind].filter((one) => matchesSearch(`${one.name} ${one.where}`, query)) : [],
  })).filter(({ found }) => found.length > 0);

  const chosen = draft.sources.filter((key) => named.has(key));
  const left = useMemo(() => progressOf(draft, withGoal(draft, goals), snapshot, { now: new Date() }).open.length, [draft, goals, snapshot]);
  const toggle = (key: string) => setDraft((now) => ({ ...now, sources: now.sources.includes(key) ? now.sources.filter((one) => one !== key) : [...now.sources, key] }));
  const submit = async () => {
    if (!ready) return;
    setSaving(true);
    if (await onSave(draft)) onClose();
    else setSaving(false);
  };
  const mark = ({ key, project }: Choice) => key[0] === 't' ? <Icon name="check" size="sm" /> : (
    <span className="hash" style={markerStyle(project.color)}>
      {key[0] === 's' ? <Icon name="section" size="sm" /> : project.inbox_project ? <Icon name="inbox" size="sm" />
        : projectIconOf(project) ? <ProjectIcon iconId={projectIconOf(project)!} size="sm" style={{ color: 'inherit' }} /> : '#'}
    </span>
  );
  const title = say(known ? 'edit' : 'create');

  return (
    <Overlay open onClose={onClose} label={title} size="sm">
      <div className="sheet-head"><h2>{title}</h2><button className="iconbtn" aria-label={say('close')} onClick={onClose}><Icon name="close" /></button></div>
      <div className="sheet-body projectform goal-form">
        <div className="pcx pcx-single goal-title">
          <span className="pcx-icon static"><span className="hash goal-mark"><Icon name="goal" size="sm" /></span></span>
          <div className="pcx-main">
            <input className="pcx-name" data-autofocus maxLength={100} value={draft.name} aria-label={say('title')} placeholder={say('example')} autoComplete="off"
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); } }} />
          </div>
        </div>
        <div className="goal-line"><span>{t('detail.deadline')}</span>
          <DateField variant="chip" icon="deadline" value={draft.date} onChange={(date) => setDraft({ ...draft, date: date.slice(0, 10) })} label={t('detail.deadline')} placeholder={say('noDate')} /></div>
        <div className="goal-what">
          <div className="goal-line"><span id="goal-what">{say('content')}</span>
            <small className="goal-left">{chosen.length ? say('count', { n: left }) + (chosen.some((key) => key[0] !== 't') ? say('future') : '') : say('later')}</small></div>
          {chosen.length > 0 && <div className="goal-chips">
            {chosen.slice(0, all ? undefined : CHIPS).map((key) => {
              const one = named.get(key)!;
              return <button key={key} type="button" aria-label={say('drop', { g: one.name })} onClick={() => toggle(key)}>{mark(one)}<span>{one.name}</span><Icon name="close" size="sm" /></button>;
            })}
            {!all && chosen.length > CHIPS && <button type="button" onClick={() => setAll(true)}>+{chosen.length - CHIPS}</button>}
          </div>}
          <div className="goal-search"><Icon name="search" size="sm" /><input type="search" value={search} placeholder={say('find')} aria-label={say('find')} onChange={(event) => setSearch(event.target.value)} /></div>
          <div className="goal-list" role="group" aria-labelledby="goal-what">
            {groups.map(({ kind, found }) => (
              <div key={kind}>
                {query && <h3>{say(kind)}</h3>}
                {found.slice(0, SHOWN).map((one) => {
                  const on = draft.sources.includes(one.key);
                  const other = goals.find((goal) => goal.id !== draft.id && goal.state !== 'achieved' && goal.sources.includes(one.key));
                  const about = [one.where, other && say(on ? 'leaves' : 'inside', { g: other.name })].filter(Boolean).join(' · ');
                  return (
                    <button key={one.key} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(one.key)}>
                      {mark(one)}<span><b>{one.name}</b>{about && <small>{about}</small>}</span><i>{on && <Icon name="check" size="sm" />}</i>
                    </button>
                  );
                })}
                {found.length > SHOWN && <p>+ {found.length - SHOWN}</p>}
              </div>
            ))}
            {!groups.length && <p>{say('noMatch')}</p>}
          </div>
        </div>
      </div>
      <div className="sheet-foot">
        <button className="btn quiet" onClick={onClose}>{say('cancel')}</button>
        <button className="btn primary" disabled={!ready} onClick={() => void submit()}>{say(known ? 'save' : 'add')}</button>
      </div>
    </Overlay>
  );
}
