import { createPortal } from 'react-dom';
import { useDismissiblePopover } from '@/hooks/useDismissiblePopover';
import { formatDayOrName, formatTime } from '@/domain/dates';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { command, newUuid } from '@/api/commands';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import type { Reminder } from '@/domain/types';
import { Icon } from './Icon';
import { readNaturalDate, readTime } from '@/domain/nlp';

type Draft = { id?: string; type: 'relative' | 'absolute'; minutes: string; date: string; urgent: boolean };
export function ReminderPanel({ sidebar = false, taskId, value, onSetDate, drafts, onDraftsChange }: { sidebar?: boolean; taskId?: string; value: string; onSetDate?: () => void; drafts?: Reminder[]; onDraftsChange?: (reminders: Reminder[]) => void }) {
  const { locale, t } = useT();
  const fr = locale === 'fr';
  const snapshot = useStore(s => s.snapshot);
  const apply = useStore(s => s.apply);
  const [deleted, setDeleted] = useState<Reminder | null>(null);
  const reminders = drafts ?? Object.values(snapshot.reminders).filter(r => r.item_id === taskId && !r.is_deleted && r.type !== 'location');
  const limits = snapshot.user_plan_limits?.current;
  const [error, setError] = useState('');
  const dueOnly = limits?.reminders === false && limits.reminders_at_due;
  const blocked = limits?.reminders === false && !limits.reminders_at_due;
  const blank = (): Draft => ({ type: 'absolute', minutes: dueOnly ? '0' : '30', date: '', urgent: false });
  const [draft, setDraft] = useState<Draft | null>(() => sidebar || reminders.length ? null : blank());
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const editing = sidebar && !!draft;
  useDismissiblePopover(editing, trigger, panel, () => setDraft(null));
  useLayoutEffect(() => {
    const node = panel.current;
    const button = trigger.current;
    if (!editing || !node || !button) return;
    // Keep the tabs under the pointer even if the second pane is shorter.
    const openingHeight = node.offsetHeight;
    const place = () => {
      const box = button.getBoundingClientRect();
      const height = openingHeight;
      const top = box.bottom + height + 12 <= window.innerHeight ? box.bottom + 4 : box.top - height - 4;
      node.style.left = Math.max(8, Math.min(box.left, window.innerWidth - node.offsetWidth - 8)) + 'px';
      node.style.top = Math.max(8, top) + 'px';
      node.style.maxHeight = Math.max(0, window.innerHeight - Math.max(8, top) - 8) + 'px';
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [editing]);
  useEffect(() => {
    if (!deleted) return;
    const timer = window.setTimeout(() => setDeleted(null), 5000);
    return () => window.clearTimeout(timer);
  }, [deleted]);
  const hour12 = useStore(s => s.prefs.hour12);
  const timed = value.includes('T');
  const dateFormat = useStore(s => s.prefs.dateFormat);
  const editableDate = (value: string) => {
    const date = new Date(value);
    const day = date.toLocaleDateString(dateFormat === 'mdy' ? 'en-US' : 'fr-FR');
    return day + ' ' + formatTime(date, locale, hour12);
  };
  const readAbsolute = (text: string): Date => {
    const original = reminders.find(r => r.id === draft?.id)?.due?.date;
    if (original && text === editableDate(original)) return new Date(original);
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) return new Date(text);
    const found = readNaturalDate(text, new Date(), { locale, dateFormat });
    if (found?.hasTime && found.matched.trim().length === text.trim().length) return new Date(found.date);
    const time = readTime(text, locale);
    if (time && time.start === 0 && time.end === text.trim().length) { const result = new Date(); result.setHours(time.hours, time.minutes, 0, 0); if (result.getTime() <= Date.now()) result.setDate(result.getDate() + 1); return result; }
    return new Date(NaN);
  };
  const open = (r?: Reminder) => {
    setError('');
    setDeleted(null);
    setDraft(r ? { id: r.id, type: r.type === 'absolute' ? 'absolute' : 'relative',
      minutes: String(r.minute_offset ?? 0), date: r.due?.date ? editableDate(r.due.date) : '',
      urgent: Boolean(r.is_urgent) } : blank());
  };
  const locked = blocked || (dueOnly && (draft?.type === 'absolute' || Number(draft?.minutes) !== 0));
  const missingTime = draft?.type === 'relative' && !timed;
  const save = () => {
    if (!draft || locked || missingTime) return;
    setError('');
    const minutes = Number(draft.minutes);
    if (draft.type === 'relative' && (!timed || !Number.isInteger(minutes) || minutes < 0 || (dueOnly && minutes !== 0) || draft.minutes.trim() === '')) { setError(fr ? 'Choisis une heure de début et un nombre de minutes valide.' : 'Choose a start time and a valid number of minutes.'); return; }
    const instant = readAbsolute(draft.date.trim());
    if (draft.type === 'absolute' && (!draft.date || !Number.isFinite(+instant) || +instant <= Date.now())) { setError(fr ? 'Choisis une date et une heure futures.' : 'Choose a future date and time.'); return; }
    if (!draft.id && limits && limits.max_reminders_time >= 0 && Object.values(snapshot.reminders).filter(r => !r.is_deleted && r.type !== 'location').length + (drafts?.length ?? 0) >= limits.max_reminders_time) { setError(fr ? 'Limite de rappels du forfait atteinte.' : 'Your plan’s reminder limit has been reached.'); return; }
    if (reminders.some(r => r.id !== draft.id && r.type === draft.type && (draft.type === 'relative' ? r.minute_offset === minutes : r.due?.date && +new Date(r.due.date) === +instant))) { setError(fr ? 'Ce rappel existe déjà.' : 'This reminder already exists.'); return; }
    const tempId = draft.id ?? newUuid();
    const fields = draft.type === 'relative' ? { type: 'relative', minute_offset: minutes, is_urgent: draft.urgent } : { type: 'absolute', due: { date: instant.toISOString() }, is_urgent: draft.urgent };
    if (drafts && onDraftsChange) {
      const reminder = { id: tempId, item_id: '', due: draft.type === 'absolute' ? { date: instant.toISOString(), string: '', lang: locale, is_recurring: false, timezone: null } : null, minute_offset: draft.type === 'relative' ? minutes : undefined, type: draft.type, is_urgent: draft.urgent, is_deleted: false } as Reminder;
      onDraftsChange([...drafts.filter(r => r.id !== tempId), reminder]);
      setDraft(null);
      return;
    }
    if (!taskId) return;
    const cmd = draft.id ? command('reminder_update', { id: draft.id, ...fields }) : command('reminder_add', { item_id: taskId, ...fields }, tempId);
    const reminder = { ...(snapshot.reminders[tempId] ?? {}), id: tempId, item_id: taskId, due: draft.type === 'absolute' ? { date: instant.toISOString(), string: '', lang: locale, is_recurring: false } : null, minute_offset: draft.type === 'relative' ? minutes : undefined, type: draft.type, is_urgent: draft.urgent, is_deleted: false } as Reminder;
    void apply([cmd], s => ({ ...s, reminders: { ...s.reminders, [tempId]: reminder } }));
    setDraft(null);
  };
  const remove = (r: Reminder) => {
    if (drafts && onDraftsChange) { onDraftsChange(drafts.filter(d => d.id !== r.id)); setDeleted(r); return; }
    void apply([command('reminder_delete', { id: r.id })], s => { const reminders = { ...s.reminders }; delete reminders[r.id]; return { ...s, reminders }; });
    setDeleted(r);
  };
  const undoDelete = () => {
      const r = deleted;
      if (!r) return;
      if (drafts && onDraftsChange) { onDraftsChange([...drafts, r]); setDeleted(null); return; }
      const id = newUuid();
      const args = { item_id: r.item_id, type: r.type, ...(r.type === 'relative' ? { minute_offset: r.minute_offset } : { due: r.due }), is_urgent: !!r.is_urgent, ...(r.notify_uid ? { notify_uid: r.notify_uid } : {}) };
      void apply([command('reminder_add', args, id)], s => ({ ...s, reminders: { ...s.reminders, [id]: { ...r, id } } }));
      setDeleted(null);
  };
  const format = (date: Date) => [formatDayOrName(date, locale, dateFormat), formatTime(date, locale, hour12)].join(' ');
  const display = (r: Reminder) => {
    if (r.type === 'absolute' && r.due) return format(new Date(r.due.date));
    if (!r.minute_offset) return fr ? 'À l’heure de la tâche' : 'At task time';
    return r.minute_offset + (fr ? ' min avant' : ' min before');
  };
  const add = fr ? 'Ajouter un rappel' : 'Add reminder';
  const dateLabel = fr ? 'Date et heure' : 'Date and time';
  const removeLabel = fr ? 'Supprimer le rappel' : 'Delete reminder';
  const preview = draft?.type === 'absolute' && draft.date ? readAbsolute(draft.date.trim()) : null;
  const editor = draft && <div className="reminder-editor" onKeyDown={e => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      save();
    }
  }}>
    <div className="reminder-types" role="group" aria-label={fr ? 'Type de rappel' : 'Reminder type'}>
      {(['absolute', 'relative'] as const).map(type =>
        <button key={type} type="button" disabled={!!draft.id && draft.type !== type}
          aria-pressed={draft.type === type} onClick={() => { setError(''); setDraft({ ...draft, type }); }}>
          {type === 'absolute' ? dateLabel : (fr ? 'Avant la tâche' : 'Before task')}
        </button>)}
    </div>
    {locked ? <p>{fr ? 'Les rappels personnalisés nécessitent Todoist Pro ou Business.' : 'Custom reminders require Todoist Pro or Business.'}
      {dueOnly && (fr ? ' Dans « Avant la tâche », tu peux choisir l’heure de la tâche.' : ' Use “Before task” for a reminder at task time.')}</p>
    : missingTime ? <p>{fr ? 'Ajoute d’abord une date et une heure à la tâche.' : 'Add a date and time to the task first.'}
      {onSetDate && <button type="button" className="proplink" onClick={() => { setDraft(null); onSetDate(); }}>
        {fr ? 'Choisir la date et l’heure' : 'Choose date and time'}
      </button>}</p>
    : <>
      {draft.type === 'absolute' ? <div>
        <label className="pickersearch datepicker-field">
          <Icon name="calendar" size="sm" />
          <input type="text" autoFocus aria-label={dateLabel} placeholder={fr ? 'Demain à 9h' : 'Tomorrow at 9am'}
            value={draft.date} onChange={e => { setError(''); setDraft({ ...draft, date: e.target.value }); }} />
        </label>
        <p aria-live="polite">{preview && Number.isFinite(+preview) ? format(preview)
          : (fr ? 'Essaie « 9h » ou « lundi à 18h ».' : 'Try “9am” or “Monday at 6pm”.')}</p>
      </div> : dueOnly ? <p>{fr ? 'À l’heure de la tâche. Pour anticiper le rappel, passe à Todoist Pro.' : 'At task time. Earlier reminders require Todoist Pro.'}</p>
      : <label className="pickersearch datepicker-field">
        <Icon name="clock" size="sm" />
        <input type="number" autoFocus min="0" step="1" value={draft.minutes}
          aria-label={fr ? 'Minutes avant' : 'Minutes before'}
          onChange={e => { setError(''); setDraft({ ...draft, minutes: e.target.value }); }} />
        <span>{fr ? 'min avant' : 'min before'}</span>
      </label>}
      {taskId && snapshot.items[taskId]?.due?.is_recurring && <p>{draft.type === 'absolute'
        ? (fr ? 'Ce rappel à date fixe ne se répète pas avec la tâche.' : 'This fixed-date reminder does not repeat with the task.')
        : (fr ? 'Ce rappel suit chaque occurrence de la tâche.' : 'This reminder follows each occurrence of the task.')}</p>}
      <label className="setup-switch" title={fr ? 'Alarme sur l’appareil choisi dans Todoist' : 'Alarm on your selected Todoist device'}>
        <span>Urgent</span>
        <button type="button" className="switch" role="switch" aria-label="Urgent" aria-checked={draft.urgent}
          onClick={() => setDraft({ ...draft, urgent: !draft.urgent })} />
      </label>
    </>}
    {error && <p role="alert">{error}</p>}
    <div className="repeat-actions">
      <button className="btn sm" type="button" onClick={() => setDraft(null)}>{fr ? 'Annuler' : 'Cancel'}</button>
      <button className="btn sm primary" type="button" disabled={locked || missingTime || (draft.type === 'absolute' && !draft.date.trim())}
        onClick={save}>{draft.id ? (fr ? 'Enregistrer' : 'Save') : add}</button>
    </div>
  </div>;
  if (!sidebar && editor) return editor;
  return <div className="reminder-list">
    {sidebar && <button type="button" className="reminder-heading" ref={trigger} aria-haspopup="dialog"
      aria-expanded={editing} onClick={() => editing ? setDraft(null) : open()}>
      {t('detail.reminders')}<Icon name="plus" size="sm" />
    </button>}
    {reminders.map(r => <div className="reminder-line" key={r.id}>
      <button className="task-reminder" type="button" onClick={() => open(r)}>
        <Icon name="bell" size="sm" /><span>{display(r)}</span>{r.is_urgent && <small>Urgent</small>}
      </button>
      <button className="iconbtn" type="button" aria-label={removeLabel} title={removeLabel} onClick={() => remove(r)}>
        <Icon name="close" size="sm" />
      </button>
    </div>)}
    {deleted && <div role="status">{fr ? 'Rappel supprimé' : 'Reminder deleted'}
      <button type="button" onClick={undoDelete}>{fr ? 'Annuler' : 'Undo'}</button>
    </div>}
    {!sidebar && <button className="opt" type="button" onClick={() => open()}><span><Icon name="plus" size="sm" />{add}</span></button>}
    {sidebar && editor && createPortal(<div className="popover datepanel reminder-popup" role="dialog" ref={panel} aria-label={t('detail.reminders')}>
      <strong>{t('detail.reminders')}</strong>{editor}
    </div>, document.body)}
  </div>;
}
