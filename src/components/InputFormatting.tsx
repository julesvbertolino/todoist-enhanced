import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { normalizeLink } from '@/domain/editorInput';
import { useT } from '@/hooks/useT';
import { Icon, type IconName } from './Icon';
import { MarkdownLinkDialog } from './MarkdownLinkDialog';

type Field = HTMLInputElement | HTMLTextAreaElement;
type Action = 'bold' | 'italic' | 'strike' | 'code' | 'quote' | 'link';
type Selection = { from: number; to: number; left: number; top: number };

/** The editor's toolbar and link dialog for native inputs and comment textareas. */
export function useInputFormatting(field: RefObject<Field | null>, value: string, onChange: (value: string, selection?: { from: number; to: number }) => void, block = false) {
  const { t } = useT();
  const [selection, setSelection] = useState<Selection | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const linking = useRef(false);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const saved = useRef<{ from: number; to: number } | null>(null);
  const formattingUndo = useRef<Array<{ before: string; after: string; from: number; to: number }>>([]);
  const formattingRedo = useRef<Array<{ before: string; after: string; from: number; to: number }>>([]);
  const state = useRef({ value, onChange });
  state.current = { value, onChange };

  useEffect(() => {
    const update = () => {
      const el = field.current;
      if (linking.current || (document.activeElement && toolbarRef.current?.contains(document.activeElement))) return;
      if (!el || document.activeElement !== el || el.selectionStart === null || el.selectionEnd === null || el.selectionStart === el.selectionEnd) {
        setSelection(null); return;
      }
      const rect = el.getBoundingClientRect();
      // The toolbar is clamped to the viewport by its own max-width and horizontal scroll.
      const viewportTop = window.visualViewport?.offsetTop ?? 0;
      const viewportBottom = viewportTop + (window.visualViewport?.height ?? window.innerHeight);
      const preferredTop = rect.top - viewportTop >= 58 ? rect.top - 6 : rect.bottom + 58;
      setSelection({ from: el.selectionStart, to: el.selectionEnd, left: Math.max(140, Math.min(window.innerWidth - 140, rect.left + rect.width / 2)), top: Math.min(viewportBottom - 8, Math.max(viewportTop + 56, preferredTop)) });
    };
    document.addEventListener('selectionchange', update);
    document.addEventListener('pointerup', update);
    document.addEventListener('focusin', update);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => { document.removeEventListener('selectionchange', update); document.removeEventListener('pointerup', update); document.removeEventListener('focusin', update); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [field]);

  const replace = (next: string, from: number, to: number) => {
    formattingUndo.current.push({ before: state.current.value, after: next, from, to });
    formattingRedo.current = [];
    state.current.onChange(next, { from, to });
    requestAnimationFrame(() => { const el = field.current; if (!el) return; el.focus(); el.setSelectionRange(from, to); });
  };
  const apply = (action: Action) => {
    const el = field.current;
    const range = saved.current ?? (el && el.selectionStart !== null && el.selectionEnd !== null ? { from: el.selectionStart, to: el.selectionEnd } : null);
    if (!range || range.from >= range.to) return;
    const raw = state.current.value;
    const { from, to } = range;
    if (action === 'link') { saved.current = range; linking.current = true; setLinkText(raw.slice(from, to)); setLinkUrl(''); setLinkOpen(true); setSelection(null); return; }
    const marker = action === 'bold' ? '**' : action === 'italic' ? '*' : action === 'strike' ? '~~' : action === 'code' ? '`' : '';
    if (action === 'quote') {
      const lineStart = raw.lastIndexOf('\n', from - 1) + 1;
      const lineEnd = raw.indexOf('\n', to);
      const end = lineEnd < 0 ? raw.length : lineEnd;
      const lines = raw.slice(lineStart, end).split('\n');
      const remove = lines.every((line) => /^> ?/.test(line));
      const text = lines.map((line) => remove ? line.replace(/^> ?/, '') : `> ${line}`).join('\n');
      replace(raw.slice(0, lineStart) + text + raw.slice(end), lineStart, lineStart + text.length);
    } else if (raw.slice(from, from + marker.length) === marker && raw.slice(to - marker.length, to) === marker && to - from > marker.length * 2) {
      replace(raw.slice(0, from) + raw.slice(from + marker.length, to - marker.length) + raw.slice(to), from, to - marker.length * 2);
    } else if (raw.slice(from - marker.length, from) === marker && raw.slice(to, to + marker.length) === marker) {
      replace(raw.slice(0, from - marker.length) + raw.slice(from, to) + raw.slice(to + marker.length), from - marker.length, to - marker.length);
    } else {
      replace(raw.slice(0, from) + marker + raw.slice(from, to) + marker + raw.slice(to), from + marker.length, to + marker.length);
    }
    saved.current = null;
  };
  const closeLink = () => { linking.current = false; setLinkOpen(false); const range = saved.current; saved.current = null; requestAnimationFrame(() => { field.current?.focus(); if (range) field.current?.setSelectionRange(range.from, range.to); }); };
  const applyLink = () => {
    const url = normalizeLink(linkUrl), range = saved.current;
    if (!url || !range) return;
    const text = linkText.replace(/\[/g, '\\[').replace(/\]/g, '\\]');
    const result = `[${text}](${url.replace(/\)/g, '%29')})`;
    const raw = state.current.value;
    linking.current = false; setLinkOpen(false); saved.current = null;
    replace(raw.slice(0, range.from) + result + raw.slice(range.to), range.from + result.length, range.from + result.length);
  };
  const keydown = (event: KeyboardEvent<Field>): boolean => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.nativeEvent.isComposing) return false;
    const key = event.key.toLowerCase();
    if (key === 'z' || key === 'y') {
      const redo = key === 'y' || event.shiftKey;
      const source = redo ? formattingRedo.current : formattingUndo.current;
      const target = redo ? formattingUndo.current : formattingRedo.current;
      const entry = source.at(-1);
      if (entry && state.current.value === (redo ? entry.before : entry.after)) {
        event.preventDefault(); event.stopPropagation();
        source.pop(); target.push(entry);
        const next = redo ? entry.after : entry.before;
        state.current.onChange(next);
        requestAnimationFrame(() => { const el = field.current; if (!el) return; el.focus(); const at = Math.min(entry.from, next.length); el.setSelectionRange(at, at); });
        return true;
      }
    }
    const action = key === 'b' ? 'bold' : key === 'i' ? 'italic' : key === 'k' ? 'link' : null;
    if (!action || event.currentTarget.selectionStart === event.currentTarget.selectionEnd) return false;
    event.preventDefault(); event.stopPropagation(); apply(action); return true;
  };
  const buttons: Array<[Action, IconName]> = [['bold', 'bold'], ['italic', 'italic'], ['strike', 'strike'], ['code', 'code'], ...(block ? [['quote', 'quote'] as [Action, IconName]] : []), ['link', 'link']];
  const toolbar = <>
    {selection && !linkOpen && createPortal(<div ref={toolbarRef} className="md-toolbar" role="toolbar" aria-label={t('editor.formatting')} style={{ left: selection.left, top: selection.top }}>
      {buttons.map(([action, icon]) => <button key={action} type="button" aria-label={t(`editor.${action}`)} title={t(`editor.${action}`)} onPointerDown={(event) => { event.preventDefault(); saved.current = { from: selection.from, to: selection.to }; }} onClick={() => apply(action)}><Icon name={icon} /></button>)}
    </div>, document.body)}
    {linkOpen && <MarkdownLinkDialog text={linkText} url={linkUrl} onText={setLinkText} onUrl={setLinkUrl} onClose={closeLink} onApply={applyLink} returnFocusTo={() => field.current} />}
  </>;
  return { toolbar, keydown, linking, ownsFocus: (target: EventTarget | null) => target instanceof Node && !!toolbarRef.current?.contains(target) };
}
