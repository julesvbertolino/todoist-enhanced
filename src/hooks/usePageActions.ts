import { useLayoutEffect, useRef, useState } from 'react';

/** What a page keeps clear above its content: the height of the phone's top bar, nothing on a wide screen. */
export const screenTop = (screen: Element) => parseFloat(getComputedStyle(screen).paddingTop) || 0;

/**
 * The page's controls, followed by the reader (#703).
 *
 * There is one set of controls, drawn into one element that changes place:
 * the page header while it is in view, then the compact bar, or the bar a
 * phone already has at its top. Two copies would be two Display panels, and
 * drawing them again somewhere else would close the one that is open.
 */
export function usePageActions(phone: boolean) {
  const [host] = useState(() => Object.assign(document.createElement('div'), { className: 'pactions' }));
  const head = useRef<HTMLDivElement>(null);
  const home = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);

  useLayoutEffect(() => {
    const header = head.current!;
    const screen = header.closest('.screen');
    const place = (gone: boolean) => {
      const target = gone ? (phone ? document.querySelector('.mobile-top-actions') : bar.current) : home.current;
      if (!target || host.parentElement === target) return;
      const focused = document.activeElement;
      // The header keeps its height without its controls, so nothing below it moves.
      header.style.minHeight = gone ? `${header.offsetHeight}px` : '';
      target.append(host);
      if (focused instanceof HTMLElement && host.contains(focused)) focused.focus({ preventScroll: true });
      setAway(gone && !phone);
    };
    place(false);
    if (!screen) return;

    let gone = false;
    // An open panel stays where it was opened: its button moves once it is closed.
    // Boards and tables scroll inside themselves: a bar there would cover their own headings.
    const scrollsItself = () => !phone && !!screen.querySelector('.table-scroll, .board');
    const sync = () => { if (!host.querySelector('[aria-expanded="true"]')) place(gone && !scrollsItself()); };
    const watch = new IntersectionObserver(([entry]) => {
      gone = !entry.isIntersecting && entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0) + 1;
      sync();
    }, { root: screen, rootMargin: `-${screenTop(screen)}px 0px 0px` });
    watch.observe(header);
    const closed = new MutationObserver(sync);
    closed.observe(host, { subtree: true, attributeFilter: ['aria-expanded'] });
    return () => {
      watch.disconnect();
      closed.disconnect();
      header.style.minHeight = '';
      host.remove();
    };
  }, [host, phone]);

  return { host, head, home, bar, away };
}
