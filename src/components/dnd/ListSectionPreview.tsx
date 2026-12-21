import { useDndMonitor, type DragOverEvent } from '@dnd-kit/core';
import { useEffect, useRef } from 'react';
import { reorderAtSlot, reorderRelative } from '@/domain/order';

/** A temporary visual arrangement; the real section order changes only on drop. */
export function ListSectionPreview() {
  const marker = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ source: string; groups: HTMLElement[]; slots: HTMLElement[]; mode: HTMLElement } | null>(null);
  const clear = () => {
    const current = drag.current;
    if (!current) return;
    current.groups.forEach((element) => { element.style.removeProperty('transform'); });
    current.slots.forEach((element) => element.style.removeProperty('transform'));
    current.mode.classList.remove('section-list-reordering');
    drag.current = null;
  };
  useEffect(() => () => clear(), []);
  const preview = (event: DragOverEvent) => {
    const current = drag.current;
    if (!current || !event.over) return;
    const ids = current.groups.map((group) => group.dataset.sectionId!);
    const from = ids.indexOf(current.source);
    const over = String(event.over.id);
    const relative = over.match(/^section-slot:(.+):(before|after)$/);
    const seam = over.match(/^slot:(\d+)$/);
    const next = relative ? reorderRelative(ids, current.source, relative[1], relative[2] as 'before' | 'after')
      : seam ? reorderAtSlot(ids, current.source, Number(seam[1])) : null;
    if (!next) return;
    const to = next.indexOf(current.source);
    if (from < 0 || to < 0) return;
    const source = current.groups[from];
    const seamBefore = current.slots[from];
    const distance = source.offsetHeight + (seamBefore ? seamBefore.offsetHeight + 4 : 0);
    current.groups.forEach((group, index) => {
      const shift = from < to && index > from && index <= to ? -distance
        : from > to && index >= to && index < from ? distance : 0;
      group.style.transform = shift ? `translateY(${shift}px)` : '';
      if (current.slots[index]) current.slots[index].style.transform = shift ? `translateY(${shift}px)` : '';
    });
  };
  useDndMonitor({
    onDragStart: ({ active }) => {
      const id = String(active.id);
      if (!id.startsWith('section:') || active.data.current?.surface === 'board-section') return;
      const mode = marker.current?.parentElement;
      if (!mode) return;
      const groups = Array.from(mode.querySelectorAll<HTMLElement>('.group[data-section-id]'));
      const source = id.slice('section:'.length);
      const sourceGroup = groups.find((group) => group.dataset.sectionId === source);
      if (!sourceGroup) return;
      const slots = Array.from(mode.querySelectorAll<HTMLElement>(':scope > .addsection-slot'));
      drag.current = { source, groups, slots, mode };
      mode.classList.add('section-list-reordering');
    },
    onDragOver: preview,
    onDragEnd: clear,
    onDragCancel: clear,
  });
  return <span ref={marker} hidden />;
}
