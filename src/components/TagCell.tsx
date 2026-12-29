import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { usePhone } from '@/hooks/usePhone';
import { useDismissiblePopover } from '@/hooks/useDismissiblePopover';
import { markerStyle } from '@/domain/colors';
import { withTagToggled } from '@/domain/labels';
import type { Item } from '@/domain/types';
import { Icon } from './Icon';
import { TagPicker } from './TagPicker';

const WIDTH = 240;
/** The search field and the list at its tallest (see .tagpop). */
const HEIGHT = 280;

/** The Tags column: the task's chips, opening the shared tag picker (#704). */
export function TagCell({ item }: { item: Item }) {
  const { t } = useT();
  const labels = useStore((s) => s.snapshot.labels);
  const setTaskLabels = useStore((s) => s.setTaskLabels);
  const createLabelOn = useStore((s) => s.createLabelOn);
  const [open, setOpen] = useState(false);
  const phone = usePhone();
  const [place, setPlace] = useState<CSSProperties>();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useDismissiblePopover(open, button, panel, () => setOpen(false));
  useKeyboardInset(open && phone);

  /* It follows its cell when the page moves. On a phone it stands above the
     keyboard, as in the task window (.tagpop). Opening upwards, it is held by its foot so a shorter list stays attached. */
  useLayoutEffect(() => {
    if (!open || phone) return;
    const measure = () => {
      const at = button.current?.getBoundingClientRect();
      if (!at) return;
      const up = at.bottom + HEIGHT > window.innerHeight && at.top > window.innerHeight - at.bottom;
      setPlace({
        left: Math.max(8, Math.min(at.left, window.innerWidth - WIDTH - 8)),
        ...(up ? { bottom: window.innerHeight - at.top + 4 } : { top: at.bottom + 4 }),
      });
    };
    const scrolled = (event: Event) => { if (!panel.current?.contains(event.target as Node)) measure(); };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', scrolled, true);
    return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', scrolled, true); };
  }, [open, phone]);

  const names = item.labels.filter((label) => !label.startsWith('est-'));
  return (
    <div className="tagcell">
      <button ref={button} type="button" className="fselect-face"
        aria-label={[t('detail.labels'), names.join(', ')].filter(Boolean).join(': ')}
        aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((now) => !now)}>
        {names.length === 0 ? <span className="cell-tags is-none"><Icon name="plus" size="sm" /></span> : (
          <span className="cell-tags">
            {names.slice(0, 2).map((name) => <span className="tag" key={name}
              style={markerStyle(Object.values(labels).find((entry) => entry.name === name)?.color)}><Icon name="tag" size="sm" />{name}</span>)}
            {/* In a narrow column the second tag gives way to a count that includes it (see .table-labels). */}
            {names.length > 2 && <span className="tag-more tag-more-wide">+{names.length - 2}</span>}
            {names.length > 1 && <span className="tag-more tag-more-narrow">+{names.length - 1}</span>}
          </span>
        )}
      </button>
      {open && (phone || place) && createPortal(
        <div ref={panel} className="popover tagpicker tagpop" role="dialog" aria-label={t('detail.labels')} style={phone ? undefined : { width: WIDTH, ...place }}
          /* A portal's events still climb the React tree, to the row. */
          onMouseDown={(event) => event.stopPropagation()}>
          <TagPicker
            stateOf={(name) => (item.labels.includes(name) ? 'on' : 'off')}
            onToggle={(name) => void setTaskLabels(item.id, withTagToggled(item.labels, name))}
            create={(name) => createLabelOn(item.id, name)}
          />
        </div>, document.body)}
    </div>
  );
}
