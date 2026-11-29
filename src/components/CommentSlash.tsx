import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type KeyboardEvent, type RefObject, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { useT } from '@/hooks/useT';
import { slashQuery, slashRange } from '@/domain/slashCommands';

/** Slash commands for the plain-text comment fields, without changing mentions or send shortcuts. */
export function useCommentSlash(field: RefObject<HTMLTextAreaElement>, setDraft: Dispatch<SetStateAction<string>>) {
  const { t } = useT();
  const [menu, setMenu] = useState<{ from: number; to: number; query: string; left: number; top: number } | null>(null);
  const [selected, setSelected] = useState(0);
  const holder = useRef<HTMLDivElement>(null);
  const pendingSelection = useRef<{ from: number; to: number } | null>(null);
  useLayoutEffect(() => {
    if (!pendingSelection.current || !field.current) return;
    const { from, to } = pendingSelection.current;
    pendingSelection.current = null;
    field.current.focus(); field.current.setSelectionRange(from, to);
  });
  const commands = [
    { key: 'h1', icon: 'heading2', insert: '### ', detail: t('slash.subheading') },
    { key: 'checklist', icon: 'tasks', insert: '- [ ] ', detail: t('slash.checklist') },
    { key: 'quote', icon: 'quote', insert: '> ', detail: t('slash.quote') },
    { key: 'code', icon: 'code', insert: '``', detail: t('slash.code') },
    { key: 'link', icon: 'link', insert: '[text](https://)', detail: t('slash.link') },
    { key: 'bullets', icon: 'list', insert: '- ', detail: t('slash.bullets') },
    { key: 'numbered', icon: 'list-ordered', insert: '1. ', detail: t('slash.numbered') },
  ] as const;
  const label = (key: (typeof commands)[number]['key']) => key === 'h1' ? t('slash.commentHeading') : t(`editor.${key}`);
  const filtered = menu ? commands.filter((c) => `${label(c.key)} ${c.detail}`.toLocaleLowerCase().includes(menu.query)) : [];
  useEffect(() => {
    const list = holder.current, item = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !item) return;
    const box = list.getBoundingClientRect(), rect = item.getBoundingClientRect();
    if (rect.bottom > box.bottom) list.scrollTop += rect.bottom - box.bottom;
    else if (rect.top < box.top) list.scrollTop -= box.top - rect.top;
  }, [selected, menu]);
  const update = (input: HTMLTextAreaElement) => {
    const pos = input.selectionStart, start = input.value.lastIndexOf('\n', pos - 1) + 1;
    const end = input.value.indexOf('\n', pos), line = input.value.slice(start, end < 0 ? undefined : end);
    const match = slashQuery(line, pos - start);
    if (!match || input.selectionStart !== input.selectionEnd) { setMenu(null); return; }
    const box = input.getBoundingClientRect(), height = Math.min(420, window.innerHeight * .65);
    setMenu({ from: start + match.from, to: pos, query: match.query, left: Math.max(8, Math.min(box.left, window.innerWidth - 296)), top: box.bottom + 6 + height <= innerHeight ? box.bottom + 6 : Math.max(8, box.top - height - 6) });
    setSelected(0);
  };
  const apply = (index: number) => {
    const input = field.current, command = filtered[index];
    if (!input || !menu || !command) return;
    const start = input.value.lastIndexOf('\n', menu.from - 1) + 1;
    const end = input.value.indexOf('\n', menu.to), lineEnd = end < 0 ? input.value.length : end;
    const line = input.value.slice(start, lineEnd);
    const span = slashRange(line, menu.from - start, menu.to - start);
    const from = start + span.from, to = start + span.to;
    const block = !['code', 'link'].includes(command.key);
    const prefix = block && input.value.slice(start, from).trim() ? '\n' : '';
    const next = input.value.slice(0, from) + prefix + command.insert + input.value.slice(to);
    const caret = from + prefix.length + (command.key === 'code' ? 1 : command.key === 'link' ? 1 : command.insert.length);
    pendingSelection.current = { from: caret, to: command.key === 'link' ? caret + 4 : caret };
    setMenu(null); setDraft(next);
  };
  const keydown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!menu) return false;
    if (event.key === 'Escape') { event.preventDefault(); setMenu(null); return true; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); if (filtered.length) setSelected((i) => (i + (event.key === 'ArrowDown' ? 1 : -1) + filtered.length) % filtered.length); return true; }
    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) { event.preventDefault(); apply(selected); return true; }
    return false;
  };
  const popup = menu && createPortal(<div ref={holder} className="md-slash" role="listbox" aria-label={t('slash.title')} style={{ left: menu.left, top: menu.top }}>
    <div className="md-slash-title">{t('slash.title')}</div>
    {filtered.map((command, index) => <button type="button" key={command.key} role="option" aria-selected={index === selected}
      onMouseDown={(event) => event.preventDefault()} onClick={() => apply(index)}>
      <span className="md-slash-icon"><Icon name={command.icon} /></span><span><strong>{label(command.key)}</strong><small>{command.detail}</small></span>
    </button>)}
    {filtered.length === 0 && <div className="md-slash-empty">{t('slash.empty')}</div>}
  </div>, document.body);
  return { update, keydown, popup, close: () => setMenu(null) };
}
