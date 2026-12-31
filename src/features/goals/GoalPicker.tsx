import { parseISO } from 'date-fns';
import { Icon } from '@/components/Icon';
import { Overlay } from '@/components/overlays/Overlay';
import { Select } from '@/components/Select';
import { formatDay } from '@/domain/dates';
import { goalOf } from '@/domain/goals';
import { plainTitle } from '@/domain/markdown';
import { displayTaskContent, type Item } from '@/domain/types';
import { navigate } from '@/hooks/useRoute';
import { attachTask, linkSource, useGoalBook, type Saved } from '@/store/goals';
import { useStore } from '@/store/store';
import { useGoalRequest } from './GoalMenu';
import { useGoalText } from './text';
import './goals.css';

/** Says why a goal was not saved, where it was not. */
export function useSaved() {
  const { say } = useGoalText();
  const toast = useStore((s) => s.toast);
  return async (saving: Promise<Saved>, full: 'full' | 'achievedFull' = 'full') => {
    const result = await saving;
    if (result !== 'ok') toast(say(result === 'full' ? full : 'refused'), undefined, { tone: 'error' });
    return result === 'ok';
  };
}

/** `value` null: nothing chosen yet, so it shows the goal the place already belongs to. */
export function GoalSelect({ value, place, onChange, field = false, row = false }: {
  value: string | null; place?: Pick<Item, 'project_id' | 'section_id'>; onChange: (id: string) => void; field?: boolean;
  /** A line of the project sheet, with its name. */
  row?: boolean;
}) {
  const { goals } = useGoalBook();
  const { say } = useGoalText();
  const selected = value ?? (place ? goalOf({ id: '', ...place }, goals)?.id : undefined) ?? '';
  const choices = goals.filter((goal) => goal.state === 'active' || goal.id === selected);
  if (!choices.length) return null;
  const select = (
    <Select
      variant={row ? 'field' : 'chip'} ariaLabel={say('goal')} value={selected} unset={!selected}
      unsetLabel={say(field ? 'none' : 'goal')} chipIcon={<Icon name={field && !selected ? 'plus' : 'goal'} size="sm" />}
      options={[{ value: '', label: say('none') }, ...choices.map((goal) => ({ value: goal.id, label: goal.name }))]}
      onChange={onChange}
    />
  );
  return row ? <div className="pjrow"><span>{say('goal')}</span>{select}</div> : select;
}

export function GoalField({ item }: { item: Item }) {
  const { goals } = useGoalBook();
  const { say } = useGoalText();
  const saved = useSaved();
  const current = goalOf(item, goals);
  if (!current && !goals.some((goal) => goal.state === 'active')) return null;
  return (
    <div className={`prop goal-prop${current ? '' : ' none'}`} data-prop="goal">
      <span className="proplabel">{say('goal')}</span>
      <GoalSelect field value={current?.id ?? ''} onChange={(id) => void saved(attachTask(item, id || null))} />
    </div>
  );
}

/** The goal of a task, a section or a project, chosen from its menu. */
export function GoalPicker({ source }: { source: string }) {
  const snapshot = useStore((s) => s.snapshot);
  const { goals } = useGoalBook();
  const { say } = useGoalText();
  const day = useGoalDate();
  const saved = useSaved();
  const [kind, id] = [source[0], source.slice(2)];
  const task = kind === 't' ? snapshot.items[id] : undefined;
  const name = task ? plainTitle(displayTaskContent(task)) : (kind === 'p' ? snapshot.projects : snapshot.sections)[id]?.name;
  const current = task ? goalOf(task, goals) : goals.find((goal) => goal.state !== 'achieved' && goal.sources.includes(source));
  const close = () => useGoalRequest.setState({ picking: null });
  const assign = (goalId: string | null) => { close(); void saved(task ? attachTask(task, goalId) : linkSource(source, goalId)); };
  const choices = goals.filter((goal) => goal.state === 'active' || goal === current);
  return (
    <Overlay open onClose={close} label={say('link')} size="sm">
      <div className="sheet-head centered"><h2>{name}</h2><button className="iconbtn" aria-label={say('close')} onClick={close}><Icon name="close" /></button></div>
      <div className="sheet-body goal-form">
        <p>{say(kind === 't' ? 'linkTask' : kind === 'p' ? 'linkProject' : 'linkSection')}</p>
        {choices.length > 0 && <div className="goal-list" role="radiogroup" aria-label={say('goal')}>
          {choices.map((goal) => (
            <button key={goal.id} role="radio" aria-checked={goal === current} onClick={() => assign(goal.id)}>
              <Icon name="goal" size="sm" /><span><b>{goal.name}</b><small>{day(goal.date) || say('noDate')}</small></span>
              <i>{goal === current && <Icon name="check" size="sm" />}</i>
            </button>
          ))}
        </div>}
        {!goals.some((goal) => goal.state === 'active') && (
          <button className="btn primary" onClick={() => { useGoalRequest.setState({ picking: null, starting: source }); navigate('goals'); }}>{say('create')}</button>
        )}
      </div>
      {current && <div className="sheet-foot"><button className="btn quiet" onClick={() => assign(null)}>{say('unlink')}</button></div>}
    </Overlay>
  );
}

/** A goal's day, written the way Settings writes every date. */
export function useGoalDate() {
  const { locale } = useGoalText();
  const format = useStore((s) => s.prefs.dateFormat);
  return (date: string) => date ? formatDay(parseISO(date.slice(0, 10)), locale, format) : '';
}
