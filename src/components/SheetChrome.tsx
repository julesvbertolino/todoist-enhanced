import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from './Icon';
import { useT } from '@/hooks/useT';

/**
 * The parts every bottom sheet shares on a phone (#293): the grip at the top
 * that follows a finger down, the scrim that closes it, and a "Done" at the
 * bottom. None of them is drawn on a wide screen, where the same markup is a
 * popover or a window (mobile.css).
 */

const SHEET = '.sheet, .side-sheet, .popover';

/** The sheet under the finger. */
const follow = (sheet: HTMLElement, dy: number) => {
  sheet.style.transition = 'none';
  sheet.style.transform = `translateY(${Math.max(0, dy)}px)`;
};

/** Lets go: past a third of the way, or on a flick, the sheet is put away. */
const release = (sheet: HTMLElement, dy: number, ms: number, onClose: () => void) => {
  sheet.style.transition = '';
  sheet.style.transform = '';
  if (dy > Math.min(140, sheet.offsetHeight / 3) || (dy / Math.max(1, ms) > 0.6 && dy > 40)) onClose();
};

/** Follows a touch on the grip. */
function useGrip(onClose: () => void) {
  const start = useRef<{ y: number; t: number } | null>(null);
  const sheetOf = (el: HTMLElement) => el.closest<HTMLElement>(SHEET);

  return {
    onPointerDown(e: ReactPointerEvent<HTMLElement>) {
      // A mouse never gets here in practice: the grip is not drawn on a wide screen.
      if (e.pointerType === 'mouse' || !sheetOf(e.currentTarget)) return;
      start.current = { y: e.clientY, t: performance.now() };
      // A finger keeps the drag when it leaves the grip; a pointer that is already gone has nothing to keep.
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the drag still follows the moves it hears */ }
    },
    onPointerMove(e: ReactPointerEvent<HTMLElement>) {
      const sheet = sheetOf(e.currentTarget);
      if (start.current && sheet) follow(sheet, e.clientY - start.current.y);
    },
    onPointerUp(e: ReactPointerEvent<HTMLElement>) {
      const from = start.current;
      start.current = null;
      const sheet = sheetOf(e.currentTarget);
      if (from && sheet) release(sheet, e.clientY - from.y, performance.now() - from.t, onClose);
    },
  };
}

/** The bars at the top of a sheet: they pull it down however far its content is scrolled. */
const SHEET_HEAD = '.sheet-head, .detail-top, .panelhead';
/** A press held this long is a long press (reordering, selecting text), not a pull. */
const HOLD_MS = 200;

/** Whether a pull that starts here belongs to the sheet, and not to something inside it. */
function pullsSheet(target: Element, sheet: HTMLElement): boolean {
  if (target.closest('.sheet-grip') || target.closest(SHEET) !== sheet) return false;
  if (target.closest('input, textarea, [contenteditable="true"]') === document.activeElement) return false;
  const head = !!target.closest(SHEET_HEAD);
  for (let el: Element | null = target; el; el = el === sheet ? null : el.parentElement) {
    if (getComputedStyle(el).touchAction === 'none') return false;
    if (!head && el.scrollTop > 0) return false;
  }
  return true;
}

/**
 * The rest of the sheet pulls it down too: its header always, its content once
 * scrolled to the top (#482). Touch events rather than pointer events, since
 * only a cancelled `touchmove` keeps the browser from scrolling instead.
 */
function useSheetPull(grip: React.RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const sheet = grip.current?.closest<HTMLElement>(SHEET);
    if (!sheet) return;
    let from: { x: number; y: number; t: number; pulling: boolean } | null = null;
    const down = (e: TouchEvent) => {
      from = null;
      // No grip drawn: a wide screen, or a page that is not a sheet.
      if (e.touches.length !== 1 || !grip.current?.offsetHeight || !pullsSheet(e.target as Element, sheet)) return;
      from = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now(), pulling: false };
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const dy = e.touches[0].clientY - from.y;
      if (!from.pulling) {
        const across = Math.abs(e.touches[0].clientX - from.x);
        if (dy === 0 && across === 0) return;
        if (dy <= across || !e.cancelable || performance.now() - from.t > HOLD_MS) { from = null; return; }
        from.pulling = true;
      }
      e.preventDefault();
      follow(sheet, dy);
    };
    const up = (e: TouchEvent) => {
      if (from?.pulling) release(sheet, e.type === 'touchend' ? e.changedTouches[0].clientY - from.y : 0, performance.now() - from.t, () => close.current());
      from = null;
    };
    sheet.addEventListener('touchstart', down, { passive: true });
    sheet.addEventListener('touchmove', move, { passive: false });
    sheet.addEventListener('touchend', up);
    sheet.addEventListener('touchcancel', up);
    return () => {
      sheet.removeEventListener('touchstart', down);
      sheet.removeEventListener('touchmove', move);
      sheet.removeEventListener('touchend', up);
      sheet.removeEventListener('touchcancel', up);
    };
  }, [grip]);
}

/** The grip, and the close button that sits beside it. */
export function SheetGrip({ onClose, close = true }: { onClose: () => void; close?: boolean }) {
  const { t } = useT();
  const grip = useGrip(onClose);
  const bar = useRef<HTMLDivElement>(null);
  useSheetPull(bar, onClose);
  return (
    <>
      <div ref={bar} className="sheet-grip" aria-hidden="true" {...grip} onPointerCancel={grip.onPointerUp} />
      {close && (
        <button type="button" className="iconbtn sheet-x" aria-label={t('common.close')} onClick={onClose}>
          <Icon name="close" />
        </button>
      )}
    </>
  );
}

/** Behind a sheet that is not a dialog: touching it puts the sheet away. */
export function SheetScrim({ onClick }: { onClick: () => void }) {
  return <div className="sheet-scrim" aria-hidden="true" onClick={onClick} />;
}

/** The one button at the foot of a menu that is not a dialog. */
export function SheetDone({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  return (
    <div className="sheet-done">
      <button type="button" className="btn primary" onClick={onClose}>{t('common.done')}</button>
    </div>
  );
}

/**
 * A menu that hangs under its button on a wide screen and is a sheet on a
 * phone: Display, and the other menus that look like it (#293). Everything the
 * sheet needs on a phone is here, so each menu only says what is inside it.
 */
export function PanelSheet({ className, label, onClose, children }: {
  className: string;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <SheetScrim onClick={onClose} />
      <div className={className} role="dialog" aria-label={label}>
        <SheetGrip onClose={onClose} />
        {children}
        <SheetDone onClose={onClose} />
      </div>
    </>
  );
}
