import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { Icon } from '@/components/Icon';
import { renderInlineMarkdown, renderMarkdown } from '@/domain/markdown';

/**
 * A section's title and description, to make one or to edit both at once
 * (#548). Enter saves from either field, Escape leaves everything as it was.
 */
export function SectionForm({ id, className = '', onSave, onClose }: {
  id?: string;
  className?: string;
  /** Makes the section. Without it, the one named by `id` is edited. */
  onSave?: (name: string, description: string) => void;
  onClose: () => void;
}) {
  const { t } = useT();
  // Read once: a sync landing while the form is open must not replace the text.
  const [before] = useState(() => {
    const section = useStore.getState().snapshot.sections[id ?? ''];
    return { name: section?.name ?? '', description: section?.description ?? '' };
  });
  const [name, setName] = useState(before.name);
  const [description, setDescription] = useState(before.description);
  const title = useRef<HTMLInputElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); title.current?.select(); }, []);

  const submit = () => {
    const next = { name: name.trim(), description: description.trim() };
    if (!next.name) return;
    if (onSave) onSave(next.name, next.description);
    else if (id && (next.name !== before.name || next.description !== before.description)) {
      void useStore.getState().updateSectionFields(id, { name: next.name, description: next.description || null });
    }
    onClose();
  };
  const save = t(onSave ? 'section.add' : 'common.save');
  return (
    <form
      className={`addsection-form ${className}`}
      onSubmit={(event) => { event.preventDefault(); submit(); }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      }}
      onBlur={(event) => {
        // Leaving for another part of the form is not leaving.
        if (!name.trim() && !description.trim() && !event.currentTarget.contains(event.relatedTarget)) onClose();
      }}
    >
      <input ref={title} className="addsection-field" value={name} placeholder={t('section.name')} aria-label={t('section.name')} onChange={(event) => setName(event.target.value)} />
      <textarea
        className="addsection-field"
        rows={1}
        value={description}
        placeholder={t('project.description')}
        aria-label={t('project.description')}
        onChange={(event) => setDescription(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); }
        }}
      />
      <div className="addsection-actions">
        <button type="button" className="btn quiet" onClick={onClose}>{t('common.cancel')}</button>
        <button type="submit" className="btn primary" disabled={!name.trim()}>{save}</button>
      </div>
    </form>
  );
}

/**
 * A section's description (#548): one line, whole on hover, edited in place.
 * On a phone it opens a sheet. On a board an empty one keeps its height, so
 * the first cards of every column stay level.
 */
export function Note({ id, board }: { id?: string; board?: boolean }) {
  const { t } = useT();
  const section = useStore((s) => s.snapshot.sections[id ?? '']);
  const value = section?.description || '';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [peek, setPeek] = useState(false);
  const [reading, setReading] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const delay = useRef<number | undefined>(undefined);
  const phone = matchMedia('(max-width:760px), (pointer:coarse)').matches;

  const edit = () => { setPeek(false); setEditing(true); };
  const finish = (save: boolean) => {
    if (save && id && draft.trim() !== value) {
      void useStore.getState().updateSectionFields(id, { description: draft.trim() || null });
    }
    setEditing(false);
    setReading(false);
  };
  const enter = () => { clearTimeout(delay.current); if (!phone) setPeek(true); };
  const leave = () => { delay.current = window.setTimeout(() => setPeek(false), 130); };
  useEffect(() => () => clearTimeout(delay.current), []);

  useLayoutEffect(() => {
    const box = hint.current;
    if (!peek || !box || !anchor.current) return;
    const at = anchor.current.getBoundingClientRect();
    const below = at.bottom + 4;
    box.style.left = `${Math.max(12, Math.min(innerWidth - box.offsetWidth - 12, at.left - 6))}px`;
    box.style.top = `${below + box.offsetHeight <= innerHeight - 12 ? below : Math.max(12, at.top - box.offsetHeight - 4)}px`;
    const cancel = (event: Event) => { if (!box.contains(event.target as Node)) setPeek(false); };
    window.addEventListener('scroll', cancel, true);
    window.addEventListener('resize', cancel);
    return () => {
      window.removeEventListener('scroll', cancel, true);
      window.removeEventListener('resize', cancel);
    };
  }, [peek]);

  useLayoutEffect(() => {
    if (sheet.current && !sheet.current.open) sheet.current.showModal();
    if (!editing) return;
    // Read once: a sync landing while the field is open must not replace the text.
    setDraft(useStore.getState().snapshot.sections[id ?? '']?.description || '');
    field.current?.focus();
  }, [editing, reading, id]);

  if (!value && !editing && !board) return null;

  const input = (
    <textarea
      ref={field}
      className="descfield ast-input"
      aria-label={t('section.descriptionOf', { name: section?.name ?? '' })}
      placeholder={t('project.description')}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => { if (!phone) finish(true); }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') { event.preventDefault(); finish(false); }
        if (!phone && event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault();
          finish(true);
        }
      }}
    />
  );
  const body = <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(value) }} />;

  return (
    <div className={`ast-note${value || editing ? ' filled' : ''}`} onPointerDown={(event) => event.stopPropagation()}>
      {editing && !phone ? input : value && (
        <button
          ref={anchor}
          className="descview"
          aria-label={t('section.descriptionOf', { name: section?.name ?? '' })}
          onPointerEnter={enter}
          onPointerLeave={leave}
          onFocus={enter}
          onBlur={leave}
          onKeyDown={(event) => { if (event.key === 'Escape' && peek) { setPeek(false); event.stopPropagation(); } }}
          onClick={() => (phone ? setReading(true) : edit())}
        >
          <span className="descline" dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(value, { anchors: false }) }} />
        </button>
      )}
      {peek && !editing && createPortal(
        <div ref={hint} role="note" className="deschint ast-hint" onMouseEnter={enter} onMouseLeave={leave}>{body}</div>,
        document.body,
      )}
      {phone && (editing || reading) && createPortal(
        <dialog
          ref={sheet}
          className="ast-sheet"
          aria-label={section?.name}
          onCancel={() => finish(false)}
          onClick={(event) => { if (event.target === sheet.current) finish(false); }}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <div>
            <header>
              <strong>{section?.name}</strong>
              <button className="iconbtn" aria-label={t('common.close')} onClick={() => finish(false)}><Icon name="close" /></button>
            </header>
            {editing ? input : body}
            <footer>
              {editing ? <>
                <button className="btn quiet" onClick={() => finish(false)}>{t('common.cancel')}</button>
                <button className="btn primary" onClick={() => finish(true)}>{t('common.save')}</button>
              </> : <button className="btn" onClick={edit}><Icon name="edit" size="sm" />{t('section.edit')}</button>}
            </footer>
          </div>
        </dialog>,
        document.body,
      )}
    </div>
  );
}
