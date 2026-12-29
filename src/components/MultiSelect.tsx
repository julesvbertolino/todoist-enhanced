import { useDismissiblePopover } from '@/hooks/useDismissiblePopover';
import { createPortal } from 'react-dom';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { useT } from '@/hooks/useT';

interface MultiSelectProps {
  label: string;
  changed?: boolean;
  icon?: IconName;
  variant?: 'field' | 'toolbar';
  allLabel?: string;
  value: string[] | null;
  options: Array<{ value: string; label: string; visual?: ReactNode }>;
  onChange: (value: string[] | null) => void;
  /** Draws the closed control's content in place of the label and summary. */
  face?: ReactNode;
  /** A class on the floating list, for a list that must match its surroundings. */
  popupClassName?: string;
  /** How many selected labels to spell out on the face. */
  maxSummaryLabels?: number;
  /**
   * A filter you build up by choosing (#394). With no restriction (null) the
   * "any" option is the one selected and no box is ticked; choosing an entry
   * restricts to it, and un-ticking the last one lifts the restriction.
   */
  include?: boolean;
  popupHeader?: ReactNode;
  popupFooter?: ReactNode;
  emptyMessage?: string;
  summaryOverride?: string;
}

/** A compact multi-selection with real keyboard-operable checkboxes. */
export function MultiSelect({ changed, label, value, options, onChange, allLabel, icon, variant = 'field', face, popupClassName, maxSummaryLabels = 2, include = false, popupHeader, popupFooter, emptyMessage, summaryOverride }: MultiSelectProps) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const place = useCallback(() => {
    if (!button.current) return;
    const rect = button.current.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 240), window.innerWidth - 16);
    const height = popup.current?.offsetHeight ?? 240;
    setPosition({ width, left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      top: rect.bottom + 4 + height <= window.innerHeight - 8 ? rect.bottom + 4 : Math.max(8, rect.top - height - 4) });
  }, []);
  useLayoutEffect(() => { if (open) place(); }, [open, options.length, place]);
  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    const scroll = (event: Event) => {
      const target = event.target as Element;
      if (popup.current?.contains(target)) return;
      // A filter can shorten the page, which then scrolls by itself (#703): the
      // list follows its control instead of closing after every choice.
      const rect = button.current?.getBoundingClientRect();
      if (rect && target.classList?.contains('screen') && rect.top >= 0 && rect.bottom <= window.innerHeight) place();
      else dismiss();
    };
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', scroll, true);
    return () => {
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [open, place]);
  useDismissiblePopover(open, button, popup, () => setOpen(false));
  const labels = options.filter((option) => value?.includes(option.value)).map((option) => option.label);
  const allSelected = value === null || (include ? value.length === 0 : options.length > 0 && options.every((option) => value.includes(option.value)));
  const summary = summaryOverride ?? (allSelected ? (allLabel ?? t('assignee.everyone'))
    : labels.length === 0 ? t('assignee.nobody')
    : labels.length <= maxSummaryLabels ? labels.join(maxSummaryLabels > 2 ? ', ' : ' + ') : t('assignee.selected', { count: labels.length }));
  return (
    <div className={`multiselect${variant === 'toolbar' ? ' as-toolbar' : ''}`} ref={ref} onKeyDown={(event) => {
      if (open && event.key === 'Escape') {
        event.stopPropagation(); setOpen(false); button.current?.focus();
      }
    }}>
      <button ref={button} type="button" className="fselect-face" aria-label={`${label}: ${summary}`}
        aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((previous) => !previous)}>
        {face ?? <>{icon && <Icon name={icon} size="sm" />}<span className="fselect-label">{label}</span>{changed && <i className="display-changed" aria-hidden="true" />}<span className="fselect-value">{summary}</span><Icon name="caret" size="sm" /></>}
      </button>
      {open && createPortal(<div ref={popup} className={`multiselect-options${popupClassName ? ` ${popupClassName}` : ''}`} role="dialog" aria-label={label}
        onMouseDown={(event) => event.stopPropagation()}
        style={{ position: 'fixed', zIndex: 'var(--z-drag)', width: position?.width, left: position?.left ?? -9999, top: position?.top ?? -9999, maxWidth: 'calc(100vw - 16px)', maxHeight: 'min(240px, calc(100vh - 16px))' }}>
        {popupHeader}
        {options.length === 0 && emptyMessage ? <p className="tablemenu-empty">{emptyMessage}</p> : include
          /* A filter you build by choosing: "Any tag" is a line like the others, ticked while nothing is chosen. */
          ? <label className="multiselect-any">
            <span className="multiselect-label">{allLabel ?? t('assignee.everyone')}</span>
            <input type="checkbox" checked={allSelected} onChange={() => onChange(null)} />
            <span className="multiselect-check" aria-hidden="true"><Icon name="check" size="sm" /></span>
          </label>
          : <button type="button" className="multiselect-all" aria-pressed={allSelected} onClick={() => onChange(null)}><Icon name="check" size="sm" />{allLabel ?? t('assignee.everyone')}</button>}
        {options.map((option) => <label key={option.value}>
          {option.visual && <span className="multiselect-avatar">{option.visual}</span>}
          <span className="multiselect-label">{option.label}</span>
          <input type="checkbox" checked={include ? Boolean(value?.includes(option.value)) : value === null || value.includes(option.value)} onChange={() => {
            if (include) {
              const selected = value ?? [];
              const next = selected.includes(option.value) ? selected.filter((id) => id !== option.value) : [...selected, option.value];
              onChange(next.length === 0 ? null : next);
              return;
            }
            const selected = value ?? options.map((entry) => entry.value);
            const next = selected.includes(option.value) ? selected.filter((id) => id !== option.value) : [...selected, option.value];
            onChange(options.every((entry) => next.includes(entry.value)) ? null : next);
          }} />
          <span className="multiselect-check" aria-hidden="true"><Icon name="check" size="sm" /></span>
        </label>)}
        {popupFooter}
      </div>, document.body)}
    </div>
  );
}
