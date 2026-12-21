import { useDismissiblePopover } from '@/hooks/useDismissiblePopover';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';
import { markerStyle } from '@/domain/colors';
import { useT } from '@/hooks/useT';
import { matchesSearch } from '@/domain/search';

export interface SelectOption {
  value: string;
  label: string;
  /** A Todoist colour name, drawn as the project marker beside the label. */
  marker?: string;
  visual?: ReactNode;
  /** Drawn in place of a marker, where the option is not a project. */
  icon?: IconName;
  /** Indented under the option above it, as a section is under its project. */
  sub?: boolean;
  /** What the face says once this is chosen, when the label alone would not place it. */
  face?: string;
  /** A sentence under the label, in the list and, in a `row`, on the closed control too. */
  hint?: string;
  /** Context displayed beside this option only while searching. */
  searchHint?: string;
  /** A destructive entry, drawn in red ("Remove from project"). */
  danger?: boolean;
  /** A small button at the right of the row that does something without choosing it (a preview). */
  action?: { icon: IconName; label: string; run: () => void };
}

interface SelectProps {
  /** Show a filter name and its current value on the same row. */
  inlineFilter?: { label: string; icon: IconName };
  /** Printed above the control. Omit it when the row already names the setting. */
  label?: string;
  changed?: boolean;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  /** Used as the accessible name when no visible label is printed. */
  ariaLabel?: string;
  /** Shown when nothing matches the current value. */
  placeholder?: string;
  /** Overrides the automatic search field shown for long option lists. */
  searchable?: boolean;
  /**
   * How the closed control is drawn: a field (a labelled box with a caret),
   * or a chip in a row of them, the composer's planning line (#113).
   */
  variant?: 'field' | 'chip' | 'icon' | 'row';
  /** A chip standing for nothing set yet: a dashed "+ label" rather than a value. */
  unset?: boolean;
  /** What an unset chip says. */
  unsetLabel?: string;
  /** The chip's own glyph, where the option's marker or icon is not the right one. */
  chipIcon?: ReactNode;
  faceIcon?: ReactNode;
  /** A colour the set chip is tinted with, where the value has one but no project marker (a priority). */
  tint?: string;
  /** The list is exactly as wide as the control, however long its options are. */
  matchWidth?: boolean;
  maxPopupWidth?: number;
  popupClassName?: string;
  /** Group projects before sections in search results. */
  flattenSearch?: boolean;
  /** Drawn as it is but greyed, and it does not open: the value can be read, not changed. */
  disabled?: boolean;
  /** What a greyed control says when pointed at. */
  title?: string;
}

/**
 * A select drawn entirely by us.
 *
 * It used to keep a native `<select>` underneath and paint a face on top,
 * which was a reasonable trade until you actually clicked one: macOS opens its
 * own list, in its own type, at its own size, in the middle of a dialog this
 * app drew — and the seam is the only thing you see. So the list is ours too.
 *
 * What the native control was giving us is rebuilt rather than dropped: arrow
 * keys and Home/End move the highlight, typing jumps to a match, Enter
 * chooses, Escape closes, and the list is drawn into the document so no
 * scrolling box can clip it.
 */
export function Select({ changed,
  label, value, options, onChange, ariaLabel, placeholder, inlineFilter, searchable: searchableProp,
  variant = 'field', unset = false, unsetLabel, chipIcon, faceIcon, tint, matchWidth = false, maxPopupWidth, popupClassName, disabled = false, title, flattenSearch = false,
}: SelectProps) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  /* The list scrolls to follow the keyboard, never the pointer: scrolling under a moving mouse made it run away. */
  const pointerMoved = useRef(false);
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [quiet, setQuiet] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const searchable = searchableProp ?? options.length > 8;

  const current = useMemo(
    () => options.find((option) => option.value === value),
    [options, value],
  );
  const filtered = useMemo(() => {
    if (!query.trim()) return options;
    const matches = options.filter((option) =>
      matchesSearch(`${option.label} ${option.face ?? ''}`, query));
    return flattenSearch
      ? [...matches.filter((option) => !option.sub), ...matches.filter((option) => option.sub)]
      : matches;
  }, [options, query, flattenSearch]);

  // Opening starts on what is already chosen, not at the top of the list.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    const at = options.findIndex((option) => option.value === value);
    setActive(at < 0 ? 0 : at);
    if (searchable) requestAnimationFrame(() => searchRef.current?.focus());
  }, [open, options, value, searchable]);

  useEffect(() => {
    if (open && query) setActive(0);
  }, [open, query]);

  useLayoutEffect(() => {
    if (!open) return;
    const button = buttonRef.current?.getBoundingClientRect();
    if (!button) return;
    const height = listRef.current?.offsetHeight ?? 240;
    const margin = 8;
    const below = button.bottom + 4;
    const top = below + height > window.innerHeight - margin
      ? Math.max(margin, button.top - height - 4)
      : below;
    const width = Math.min(button.width, window.innerWidth - margin * 2, maxPopupWidth ?? Infinity);
    const popupWidth = matchWidth ? width : Math.min(maxPopupWidth ?? Infinity, Math.max(width, listRef.current?.offsetWidth ?? width));
    const left = Math.max(margin, Math.min(button.left, window.innerWidth - margin - popupWidth));
    setPosition({ top, left, width });
  }, [open, filtered.length, searchable, matchWidth, maxPopupWidth]);

  useDismissiblePopover(open, buttonRef, listRef, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [open]);

  // The highlighted row is kept in view as the highlight moves.
  useEffect(() => {
    if (!open) return;
    if (pointerMoved.current) { pointerMoved.current = false; return; }
    listRef.current
      ?.querySelector<HTMLElement>('[data-active="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function choose(at: number) {
    const option = filtered[at];
    if (!option) return;
    onChange(option.value);
    setOpen(false);
    /* Focus comes back to the field for the keyboard, without the ring a
       pick would otherwise leave on it (#25); the next key shows it again. */
    setQuiet(true);
    buttonRef.current?.focus();
  }

  /** Typing a letter jumps to the next option starting with it. */
  function typeAhead(key: string) {
    const now = Date.now();
    typed.current.text = now - typed.current.at > 600 ? key : typed.current.text + key;
    typed.current.at = now;
    const query = typed.current.text.toLowerCase();
    const from = typed.current.text.length === 1 ? active + 1 : active;
    for (let step = 0; step < options.length; step += 1) {
      const at = (from + step) % options.length;
      if (options[at].label.toLowerCase().startsWith(query)) {
        setActive(at);
        return;
      }
    }
  }

  function onKeyDown(event: React.KeyboardEvent) {
    pointerMoved.current = false;
    if (!open) {
      if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); return; }
    if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); choose(active); return; }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filtered.length > 0) setActive((at) => (at + 1) % filtered.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filtered.length > 0) setActive((at) => (at - 1 + filtered.length) % filtered.length);
      return;
    }
    if (event.key === 'Home') { event.preventDefault(); setActive(0); return; }
    if (event.key === 'End') { event.preventDefault(); setActive(filtered.length - 1); return; }
    if (!searchable && event.key.length === 1 && !event.metaKey && !event.ctrlKey) typeAhead(event.key);
  }

  const list = open && (
    <div
      className={`popover listbox${popupClassName ? ` ${popupClassName}` : ''}`}
      aria-label={ariaLabel ?? label}
      ref={listRef}
      style={{
        top: position?.top ?? -9999,
        left: position?.left ?? -9999,
        minWidth: position?.width,
        maxWidth: maxPopupWidth ? `min(${maxPopupWidth}px, calc(100vw - 16px))` : 'calc(100vw - 16px)',
        ...(matchWidth ? { width: position?.width, maxWidth: position?.width } : {}),
        visibility: position ? undefined : 'hidden',
      }}
    >
      {searchable && (
        <div className="pickersearch">
          <Icon name="search" size="sm" />
          <input
            ref={searchRef}
            value={query}
            placeholder={t('nav.search')}
            aria-label={t('nav.search')}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
      )}
      <div role="listbox" aria-label={ariaLabel ?? label}>
      {filtered.length === 0 && <p className="menuhint">{t('search.noResults')}</p>}
      {filtered.map((option, at) => (
        <button
          key={option.value}
          type="button"
          role="option"
          aria-selected={option.value === value}
          data-active={at === active || undefined}
          className={`opt${at === active ? ' active' : ''}${option.sub && !(flattenSearch && query.trim()) ? ' sectionopt' : ''}${option.danger ? ' danger' : ''}`}
          onMouseEnter={() => { pointerMoved.current = true; setActive(at); }}
          onMouseDown={(event) => { event.preventDefault(); choose(at); }}
        >
          {option.visual}
          {option.icon && <Icon name={option.icon} size="sm" />}
          {option.marker !== undefined && (
            <span className="hash" style={markerStyle(option.marker)}>#</span>
          )}
          {option.hint
            ? <span className="listbox-text"><span className="listbox-label">{option.label}</span><small>{option.hint}</small></span>
            : <span className="listbox-label">{option.label}</span>}
          {flattenSearch && query.trim() && option.searchHint && <small className="listbox-search-hint" title={option.searchHint}>{option.searchHint}</small>}
          {option.value === value && <Icon name="check" size="sm" />}
          {option.action && (
            <span
              role="button"
              tabIndex={-1}
              className="opt-action"
              aria-label={option.action.label}
              title={option.action.label}
              onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); option.action?.run(); }}
            ><Icon name={option.action.icon} size="sm" /></span>
          )}
        </button>
      ))}
      </div>
    </div>
  );

  const chip = variant === 'chip';
  const compact = variant === 'icon';
  const row = variant === 'row';

  return (
    <span className={`fselect${chip ? ' inchips' : ''}${compact ? ' as-icon' : ''}${row ? ' as-row' : ''}`}>
      {label && !chip && !compact && !inlineFilter && <span className="fselect-label">{label}{changed && <i className="display-changed" aria-hidden="true" />}</span>}
      <button
        type="button"
        ref={buttonRef}
        style={chip && !unset ? (tint ? ({ '--marker': tint } as React.CSSProperties) : current?.marker ? markerStyle(current.marker) : undefined) : undefined}
        className={`fselect-face${chip ? ' chipface' : ''}${row ? ' rowface' : ''}${chip && !unset && (tint || current?.marker) ? ' tinted' : ''}${chip && unset ? ' unset' : ''}${open ? ' open' : ''}${quiet ? ' quiet' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        title={title}
        aria-label={inlineFilter ? `${inlineFilter.label}: ${current?.label ?? ''}` : ariaLabel ?? label}
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setQuiet(false)}
        onKeyDown={(event) => { setQuiet(false); onKeyDown(event); }}
      >
        {inlineFilter ? <><Icon name={inlineFilter.icon} size="sm" /><span className="fselect-value">{inlineFilter.label}: {current?.label}</span>{changed && <i className="display-changed" aria-hidden="true" />}<Icon name="caret" size="sm" /></> : compact ? chipIcon : <>
        {faceIcon ?? (chip && chipIcon ? chipIcon : (
          <>
            {current?.visual}
            {current?.icon && <Icon name={current.icon} size="sm" />}
            {current?.marker !== undefined && (
              <span className="hash" style={markerStyle(current.marker)}>#</span>
            )}
          </>
        ))}
        {/* Cut with an ellipsis when it is long; the whole of it on hover. */}
        {row && current ? (
          <span className="fselect-value rowtext">
            <strong>{current.label}</strong>
            {current.hint && <small>{current.hint}</small>}
          </span>
        ) : (
        <span className="fselect-value" title={current?.face ?? current?.label}>
          {chip && unset ? (unsetLabel ?? label) : current?.face ?? current?.label ?? placeholder ?? ''}
        </span>
        )}
        {!chip && !faceIcon && <Icon name="caret" size="sm" />}
        </>}
      </button>
      {list && createPortal(list, document.body)}
    </span>
  );
}
