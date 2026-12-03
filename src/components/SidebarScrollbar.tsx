import { useEffect, useRef, useState, type RefObject } from 'react';

const THUMB_HEIGHT = 432;
const MIN_TRAVEL = 16;

/** A fixed-height, mouse-draggable indicator; the scroll container remains native for touch and keyboard. */
export function SidebarScrollbar({ scrollRef }: { scrollRef: RefObject<HTMLDivElement> }) {
  const [geometry, setGeometry] = useState({ top: 0, height: 0, thumbHeight: 0, offset: 0, overflow: false, edge: 'top' });
  const drag = useRef<{ pointer: number; y: number; scrollTop: number } | null>(null);

  useEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const height = scroll.clientHeight;
        const range = Math.max(0, scroll.scrollHeight - height);
        const progress = range ? Math.min(1, Math.max(0, scroll.scrollTop / range)) : 0;
        const thumbHeight = Math.min(THUMB_HEIGHT, Math.max(0, height - MIN_TRAVEL));
        const next = { top: scroll.offsetTop, height, thumbHeight, offset: (height - thumbHeight) * progress,
          overflow: range > 1 && thumbHeight > 0, edge: progress < 0.001 ? 'top' : progress > 0.999 ? 'bottom' : 'middle' };
        setGeometry((previous) => previous.top === next.top && previous.height === next.height && previous.thumbHeight === next.thumbHeight && previous.offset === next.offset
          && previous.overflow === next.overflow && previous.edge === next.edge ? previous : next);
      });
    };
    const resize = new ResizeObserver(measure);
    resize.observe(scroll);
    for (const child of Array.from(scroll.children)) resize.observe(child);
    const mutation = new MutationObserver(() => {
      for (const child of Array.from(scroll.children)) resize.observe(child);
      measure();
    });
    mutation.observe(scroll, { childList: true, subtree: true });
    scroll.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => { cancelAnimationFrame(frame); scroll.removeEventListener('scroll', measure); resize.disconnect(); mutation.disconnect(); };
  }, [scrollRef]);

  if (!geometry.overflow) return null;
  return <div className={`side-scroll-track edge-${geometry.edge}`} aria-hidden="true" style={{ top: geometry.top, height: geometry.height }}>
    <div className="side-scroll-thumb-position" style={{ transform: `translateY(${geometry.offset}px)`, height: geometry.thumbHeight }}
        onPointerDown={(event) => {
          if (event.pointerType !== 'mouse') return;
          const scroll = scrollRef.current;
          if (!scroll) return;
          drag.current = { pointer: event.pointerId, y: event.clientY, scrollTop: scroll.scrollTop };
          event.currentTarget.setPointerCapture(event.pointerId);
          event.currentTarget.dataset.dragging = 'true';
          event.preventDefault();
        }}
        onPointerMove={(event) => {
          const scroll = scrollRef.current, current = drag.current;
          if (!scroll || !current || current.pointer !== event.pointerId) return;
          const travel = geometry.height - geometry.thumbHeight;
          if (travel > 0) scroll.scrollTop = current.scrollTop + (event.clientY - current.y) * (scroll.scrollHeight - scroll.clientHeight) / travel;
        }}
        onPointerUp={(event) => { drag.current = null; delete event.currentTarget.dataset.dragging; }}
        onPointerCancel={(event) => { drag.current = null; delete event.currentTarget.dataset.dragging; }}
        onLostPointerCapture={(event) => { drag.current = null; delete event.currentTarget.dataset.dragging; }}>
      <div className="side-scroll-thumb" />
    </div>
  </div>;
}
