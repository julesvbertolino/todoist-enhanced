import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Overlay } from './Overlay';
import { Icon } from '../Icon';
import { useT } from '@/hooks/useT';
import { writeUserStatus } from '@/hooks/useUserStatus';
import { statusChanges, type StatusDraft } from '@/domain/userStatus';
import type { UserStatus } from '@/domain/types';
import { useStore } from '@/store/store';
import { activeStatus } from '@/domain/userStatus';

const EmojiPalette = lazy(() => import('../EmojiPalette').then((module) => ({ default: module.EmojiPalette })));

const localInput = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
function fromStatus(status: UserStatus | null): StatusDraft {
  return { message: status?.message ?? '', emoji: status?.emoji ?? null, activeUntil: status?.active_until ?? null,
    pauseNotifications: Boolean(status?.effects?.pause_notifications), pauseActivity: Boolean(status?.effects?.pause_activity) };
}

export function StatusDialog() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [original, setOriginal] = useState<StatusDraft | null>(null);
  const [draft, setDraft] = useState<StatusDraft>(() => fromStatus(null));
  const [endOn, setEndOn] = useState(false);
  const [endLocal, setEndLocal] = useState('');
  const [palette, setPalette] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const owner = useRef<string | undefined>(undefined);
  const currentUserId = useStore((state) => state.snapshot.user?.id);
  const emojiButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const show = (event: Event) => {
      const current = readUserStatus();
      owner.current = useStore.getState().snapshot.user?.id;
      const initial = fromStatus(current);
      const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
      const savedEnd = current?.active_until ? new Date(current.active_until) : null;
      opener.current = (event as CustomEvent<HTMLElement | null>).detail;
      setOriginal(current ? initial : null); setDraft(initial);
      setEndOn(Boolean(savedEnd && Number.isFinite(savedEnd.getTime())));
      setEndLocal(localInput(savedEnd && Number.isFinite(savedEnd.getTime()) ? savedEnd : tomorrow));
      setSaveError(false); setPalette(false); setOpen(true);
    };
    window.addEventListener('enhanced:status', show);
    return () => window.removeEventListener('enhanced:status', show);
  }, []);
  useEffect(() => {
    if (open && currentUserId !== owner.current) { setPalette(false); setOpen(false); }
  }, [open, currentUserId]);
  const endTime = endOn ? new Date(endLocal).getTime() : null;
  const invalidEnd = endOn && (!endLocal || !Number.isFinite(endTime) || endTime! <= Date.now());
  const close = () => { if (!saving) { setPalette(false); setOpen(false); } };
  const save = async () => {
    if (!draft.message.trim() || invalidEnd || saving || !owner.current || useStore.getState().snapshot.user?.id !== owner.current) return;
    const unchangedEnd = original?.activeUntil && endLocal === localInput(new Date(original.activeUntil));
    const next = { ...draft, message: draft.message.trim(), activeUntil: endOn ? (unchangedEnd ? original!.activeUntil : new Date(endLocal).toISOString()) : null };
    const changes = statusChanges(original, next);
    if (!Object.keys(changes).length) { close(); return; }
    setSaving(true);
    setSaveError(false);
    try { if (await writeUserStatus(changes)) setOpen(false); else setSaveError(true); } catch { setSaveError(true); } finally { setSaving(false); }
  };
  const suggestions = [ ['🎯', 'status.focus'], ['🏝️', 'status.vacation'], ['🤒', 'status.sick'], ['👶', 'status.parental'] ] as const;
  return <Overlay open={open} onClose={close} label={t('status.title')} size="sm" returnFocusTo={() => opener.current}>
    <div className="sheet-head"><h2>{t('status.title')}</h2><button className="iconbtn" onClick={close} aria-label={t('common.close')}><Icon name="close" /></button></div>
    <div className="sheet-body status-body">
      <div className="status-field">
        <button ref={emojiButton} type="button" className="status-emoji" aria-label={t('status.emoji')} aria-expanded={palette} onClick={() => setPalette((value) => !value)}>{draft.emoji || <Icon name="react" />}</button>
        <input data-autofocus value={draft.message} maxLength={80} aria-label={t('status.placeholder')} placeholder={t('status.placeholder')} onChange={(event) => setDraft({ ...draft, message: event.target.value })} />
        <small>{draft.message.length}/80</small>
      </div>
      {palette && <Suspense fallback={null}><EmojiPalette anchor={emojiButton.current} includeSkinTones label={t('status.emoji')} onClose={() => { setPalette(false); emojiButton.current?.focus(); }} onPick={(emoji) => { setDraft((value) => ({ ...value, emoji })); setPalette(false); emojiButton.current?.focus(); }} /></Suspense>}
      <div className="status-suggestions">{suggestions.map(([emoji, key]) => <button type="button" key={key} onClick={() => setDraft({ ...draft, emoji, message: t(key) })}><span aria-hidden="true">{emoji}</span> {t(key)}</button>)}</div>
      <StatusToggle label={t('status.notifications')} hint={t('status.notificationsHint')} checked={draft.pauseNotifications} onChange={(checked) => setDraft({ ...draft, pauseNotifications: checked })} />
      <StatusToggle label={t('status.karma')} hint={t('status.karmaHint')} checked={draft.pauseActivity} onChange={(checked) => setDraft({ ...draft, pauseActivity: checked })} />
      <StatusToggle label={t('status.end')} hint={t('status.endHint')} checked={endOn} onChange={setEndOn} />
      {endOn && <div className="status-end-fields"><label>{t('status.date')}<input type="date" value={endLocal.slice(0, 10)} onChange={(e) => setEndLocal(`${e.target.value}T${endLocal.slice(11) || '00:00'}`)} /></label><label>{t('status.time')}<input type="time" value={endLocal.slice(11)} onChange={(e) => setEndLocal(`${endLocal.slice(0, 10)}T${e.target.value}`)} /></label>{invalidEnd && <p role="alert">{t('status.invalidEnd')}</p>}</div>}
      {saveError && <p className="status-error" role="alert">{t('status.notSaved')}</p>}
    </div>
    <div className="sheet-foot status-foot"><button className="btn" onClick={close} disabled={saving}>{t('common.cancel')}</button><button className="btn primary" onClick={() => void save()} disabled={saving || !draft.message.trim() || invalidEnd}>{t('common.save')}</button></div>
  </Overlay>;
}

function StatusToggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <div className="status-toggle"><div><strong>{label}</strong><p>{hint}</p></div><button type="button" className="switch" role="switch" aria-label={label} aria-checked={checked} onClick={() => onChange(!checked)}><i /></button></div>;
}

// Read at the instant the dialog opens, including updates from another client.
function readUserStatus() { return activeStatus(useStore.getState().snapshot.user?.status); }
