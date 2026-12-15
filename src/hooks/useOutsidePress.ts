import { useEffect, useRef } from 'react';

/** Lists and pickers drawn on the body by a control inside a menu. */
const NESTED_POPUPS = '.multiselect-options, .fselect-list, .popover.listbox, .sidemenu, [data-picker-layer]';

/**
 * Calls `onOutside` when a press starts anywhere `inside` does not claim (#650).
 *
 * It listens to `pointerdown` on the document in the capture phase, so it hears
 * the press before anything underneath can keep it to itself: table cells, for
 * one, stop `mousedown` so that a press on them does not open the task, and a
 * menu listening for `mousedown` on the document never learnt it had been left.
 * `pointerdown` also covers a finger and a pen, whatever the browser does with
 * the compatibility mouse events afterwards.
 *
 * A list or picker that a control inside the menu draws on the document body
 * (a select's list, a multi-select's options, the table's Columns menu, a date
 * picker's dialog) belongs to the menu that opened it: a press there is not
 * outside. Those used to keep the press from the document altogether.
 *
 * `inside` and `onOutside` are read when the press happens, so they can be
 * written inline without the listener being added again on every render.
 */

export function useOutsidePress(
  active: boolean,
  inside: (target: Element) => boolean,
  onOutside: () => void,
): void {
  const latest = useRef({ inside, onOutside });
  latest.current = { inside, onOutside };
  useEffect(() => {
    if (!active) return;
    const press = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(NESTED_POPUPS) || latest.current.inside(target)) return;
      latest.current.onOutside();
    };
    document.addEventListener('pointerdown', press, true);
    return () => document.removeEventListener('pointerdown', press, true);
  }, [active]);
}
