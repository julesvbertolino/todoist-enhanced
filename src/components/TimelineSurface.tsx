/* The Timeline display mode: each task as a bar from its date to its deadline,
   drawn with the calendar's cards and the app's tokens. It reads the tasks
   already synchronised and writes through the ordinary task updates: no
   network work of its own (AGENTS.md). Loaded on demand (LazyTimeline). */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { addDays, differenceInCalendarDays, isSameDay, startOfDay } from 'date-fns';
import { Icon } from './Icon';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { useData } from '@/hooks/useData';
import { usePhone } from '@/hooks/usePhone';
import { completionTick } from '@/store/tick';
import { viewPrefs } from '@/store/prefs';
import { applyFilters } from '@/store/selectors';
import { scheduleCalendarTask } from '@/store/calendar';
import { dueDate, hasTime, toApiDate } from '@/domain/dates';
import { projectIdOfKey } from '@/domain/projectViews';
import { bySectionOrder } from '@/domain/orderKey';
import type { TaskPlacement } from '@/domain/dnd';
import { canStoreDurations, estimateOf, formatDuration } from '@/domain/estimates';
import { calendarPrefs } from '@/domain/calendar';
import { colorValue } from '@/domain/colors';
import { projectOccurrences } from '@/domain/projectOccurrences';
import {
  TIMELINE_DAY_WIDTH, TIMELINE_DAY_WIDTH_SMALL, TIMELINE_SCALES, timelineLateDays, timelineMovePatch, timelineRange,
  timelineScale, timelineSpan, timelineStretchPatch, type TimelineScale, type TimelineSpan,
} from '@/domain/timeline';
import { displayTaskContent, isUncompletable, toDisplayPriority, type Item } from '@/domain/types';
import { intlDate } from '@/lib/intl';
import { timelineText, type TimelineText } from '@/i18n/timeline';
import './calendar.css';
import './timeline.css';

/** The width of the task names column: a phone keeps a narrow one, names on two lines. */
const NAME_WIDTH = 280;
const NAME_WIDTH_PHONE = 128;

type Drag = { id: string; kind: 'move' | 'end'; x: number; shift: number; moved: boolean };
type Placing = { id: string; day: Date | null; x: number; y: number };
type Row = { item: Item; depth: number; parent?: Item };

export interface TimelineSurfaceProps {
  viewKey: string;
  /** Before display filters, like the calendar's. */
  items: Item[];
  onOpen: (id: string) => void;
  childrenOf?: (id: string) => Item[];
  groupBy: 'section' | 'project';
  /** Adds a task from a group's "Add task" line or a day of its lane. */
  onAddTaskTo?: (placement: TaskPlacement) => void;
}

export default function TimelineSurface({ viewKey, items, onOpen, childrenOf: pageChildrenOf, groupBy, onAddTaskTo }: TimelineSurfaceProps) {
  const { t, locale } = useT();
  const tt = (key: TimelineText, values?: Record<string, string | number>) => timelineText(locale, key, values);
  const { snapshot, childrenOf: allChildrenOf } = useData(viewKey);
  const childrenOf = pageChildrenOf ?? allChildrenOf;
  const prefs = useStore((s) => s.prefs);
  const picked = useStore((s) => s.selection);
  const demo = useStore((s) => s.demo);
  const current = viewPrefs(prefs, viewKey);
  const options = calendarPrefs(current, viewKey);
  const scale = timelineScale(options.timelineScale);
  const phone = usePhone();
  const W = (phone ? TIMELINE_DAY_WIDTH_SMALL : TIMELINE_DAY_WIDTH)[scale];
  const NAME_W = phone ? NAME_WIDTH_PHONE : NAME_WIDTH;
  const today = startOfDay(new Date());
  const showSubtasks = current.filters.showSubtasks;
  const canSetDeadline = demo || canStoreDurations(snapshot.user);

  const scroll = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ width: 0, left: 0 });
  const [tray, setTray] = useState(false);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const placingRef = useRef<Placing | null>(null);
  const suppressClick = useRef(false);

  /* ---- What is drawn ---- */
  const pool = useMemo(() => applyFilters(items.filter((item) => !item.is_deleted && !item.projection),
    { ...current.filters, includeScheduled: true }, snapshot, childrenOf), [items, current.filters, snapshot, childrenOf]);
  const kidsOf = useMemo(() => {
    const cache = new Map<string, Item[]>();
    return (item: Item) => {
      if (!cache.has(item.id)) cache.set(item.id, childrenOf(item.id).filter((kid) => !kid.is_deleted && !kid.projection));
      return cache.get(item.id)!;
    };
  }, [childrenOf]);
  const { placed, undated } = useMemo(() => {
    const ids = new Set(pool.map((item) => item.id));
    const roots = pool.filter((item) => !item.parent_id || !ids.has(item.parent_id));
    const datedKid = (item: Item) => showSubtasks && kidsOf(item).some((kid) => !kid.checked && timelineSpan(kid));
    const placed = roots.filter((item) => timelineSpan(item) || datedKid(item));
    const undated = roots.filter((item) => !item.checked && !timelineSpan(item) && !datedKid(item));
    return { placed, undated };
  }, [pool, kidsOf, showSubtasks]);

  const rowsOf = (item: Item, depth: number, parent?: Item): Row[] => {
    const rows: Row[] = [{ item, depth, parent }];
    if (showSubtasks && open.has(item.id) && depth < 4) for (const kid of kidsOf(item)) rows.push(...rowsOf(kid, depth + 1, item));
    return rows;
  };

  const range = useMemo(() => {
    const spans: TimelineSpan[] = [];
    for (const item of placed) {
      if (item.checked) continue;
      const span = timelineSpan(item);
      if (span) spans.push(span);
      if (showSubtasks) for (const kid of kidsOf(item)) { const s = !kid.checked && timelineSpan(kid); if (s) spans.push(s); }
    }
    return timelineRange(today, scale, spans);
  }, [placed, kidsOf, showSubtasks, scale, today.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = range.start;
  const days = useMemo(() => Array.from({ length: range.days }, (_, i) => addDays(start, i)), [start.getTime(), range.days]); // eslint-disable-line react-hooks/exhaustive-deps
  const x = (day: Date) => differenceInCalendarDays(day, start) * W;

  const pageProject = viewKey.startsWith('project:') ? projectIdOfKey(viewKey) : undefined;
  const groups = useMemo(() => {
    const map = new Map<string, { id: string; name: string; order: number; items: Item[] }>();
    /* A project page shows every section, empty ones included, so a task can be added to any. */
    /* Sections in the project's own order (order keys first), as the list shows them. */
    const rank = new Map(Object.values(snapshot.sections).filter((section) => !section.is_deleted).sort(bySectionOrder).map((section, at) => [section.id, at]));
    if (groupBy === 'section' && pageProject) for (const section of Object.values(snapshot.sections)) {
      if (section.project_id !== pageProject || section.is_deleted || section.is_archived) continue;
      map.set(section.id, { id: section.id, name: section.name, order: rank.get(section.id) ?? 0, items: [] });
    }
    for (const item of placed) {
      const key = groupBy === 'section' ? (item.section_id ?? '') : item.project_id;
      if (!map.has(key)) {
        const name = groupBy === 'section'
          ? (item.section_id ? snapshot.sections[item.section_id]?.name ?? '' : timelineText(locale, 'noSection'))
          : snapshot.projects[item.project_id]?.name ?? '';
        const order = groupBy === 'section'
          ? (item.section_id ? rank.get(item.section_id) ?? 0 : -1)
          : snapshot.projects[item.project_id]?.child_order ?? 0;
        map.set(key, { id: key, name, order, items: [] });
      }
      map.get(key)!.items.push(item);
    }
    /* The first day a row shows: its own, else its first dated subtask's. */
    const first = (item: Item) => {
      const own = timelineSpan(item);
      if (own) return own.start.getTime();
      const kids = kidsOf(item).map(timelineSpan).filter((span): span is TimelineSpan => !!span);
      return Math.min(...kids.map((span) => span.start.getTime()));
    };
    return [...map.values()].sort((a, b) => a.order - b.order)
      .map((group) => ({ ...group, items: group.items.sort((a, b) => Number(a.checked) - Number(b.checked) || first(a) - first(b)) }));
  }, [placed, groupBy, snapshot, locale, kidsOf, pageProject]);

  const forecast = useMemo(() => {
    const byRow = new Map<string, Date[]>();
    if (!options.futureOccurrences) return byRow;
    const repeating = placed.filter((item) => item.due?.is_recurring && !item.checked);
    for (const ghost of projectOccurrences(repeating, start, addDays(start, range.days - 1)).items) {
      if (!ghost.projection || !ghost.due) continue;
      const list = byRow.get(ghost.projection.sourceId) ?? [];
      list.push(dueDate(ghost)!);
      byRow.set(ghost.projection.sourceId, list);
    }
    return byRow;
  }, [placed, options.futureOccurrences, start.getTime(), range.days]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- Scrolling ---- */
  const frameToday = () => {
    const box = scroll.current;
    if (box) box.scrollLeft = Math.max(0, x(today) - (phone ? W : 3 * W));
  };
  useEffect(frameToday, [scale, phone, start.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const box = scroll.current;
    if (!box) return;
    const measure = () => setView((old) => (old.width === box.clientWidth && old.left === box.scrollLeft ? old : { width: box.clientWidth, left: box.scrollLeft }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    box.addEventListener('scroll', measure, { passive: true });
    return () => { observer.disconnect(); box.removeEventListener('scroll', measure); };
  }, [groups.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = (direction: 1 | -1) => scroll.current?.scrollBy({ left: direction * 7 * W * (scale === 'weeks' ? 1 : scale === 'month' ? 2 : 4), behavior: 'smooth' });
  const middle = addDays(start, Math.max(0, Math.floor((view.left + Math.max(0, view.width - NAME_W) / 2) / W)));

  /* ---- Writing ---- */
  const save = (item: Item, kind: 'move' | 'end', shift: number) => {
    const patch = kind === 'move' ? timelineMovePatch(item, shift) : timelineStretchPatch(item, shift);
    if (!patch) return;
    const before = { due: item.due ?? null, deadline: item.deadline ?? null };
    const state = useStore.getState();
    const failed = () => useStore.getState().toast(t('calendar.failed'), undefined, { tone: 'error' });
    const done = state.updateTask(item.id, patch);
    done.catch(failed);
    state.toast(tt('saved'), async () => {
      await done;
      await useStore.getState().updateTask(item.id, kind === 'move' ? before : { deadline: before.deadline });
    });
  };
  const saveRef = useRef(save); saveRef.current = save;
  const canStretch = (item: Item) => !item.checked && !item.due?.is_recurring && (!!item.deadline || canSetDeadline) && !!dueDate(item);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const held = dragRef.current;
      if (held) {
        const shift = Math.round((event.clientX - held.x) / W);
        if (shift !== held.shift || (!held.moved && Math.abs(event.clientX - held.x) > 3)) {
          dragRef.current = { ...held, shift, moved: held.moved || Math.abs(event.clientX - held.x) > 3 };
          setDrag(dragRef.current);
        }
        return;
      }
      const card = placingRef.current;
      if (card) {
        const box = scroll.current?.getBoundingClientRect(), area = canvas.current?.getBoundingClientRect();
        const inside = box && area && event.clientX > box.left + NAME_W && event.clientX < box.right && event.clientY > box.top && event.clientY < box.bottom;
        const day = inside ? addDays(start, Math.floor((event.clientX - area.left - NAME_W) / W)) : null;
        placingRef.current = { ...card, day, x: event.clientX, y: event.clientY };
        setPlacing(placingRef.current);
      }
    };
    const onEnd = () => {
      const held = dragRef.current;
      if (held) {
        dragRef.current = null; setDrag(null);
        if (held.moved) {
          suppressClick.current = true;
          window.setTimeout(() => { suppressClick.current = false; }, 0);
          const item = useStore.getState().snapshot.items[held.id];
          if (item && held.shift !== 0) saveRef.current(item, held.kind, held.shift);
        }
      }
      const card = placingRef.current;
      if (card) {
        placingRef.current = null; setPlacing(null);
        if (card.day) void scheduleCalendarTask(card.id, card.day, null)
          .catch(() => useStore.getState().toast(t('calendar.failed'), undefined, { tone: 'error' }));
      }
    };
    const onCancel = () => { dragRef.current = null; placingRef.current = null; setDrag(null); setPlacing(null); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onCancel(); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
    };
  }, [W, NAME_W, start.getTime(), t]); // eslint-disable-line react-hooks/exhaustive-deps

  const begin = (event: ReactPointerEvent, item: Item, kind: 'move' | 'end') => {
    if (phone || event.button !== 0 || item.checked || event.metaKey || event.ctrlKey) return;
    event.stopPropagation();
    if (kind === 'end') event.preventDefault();
    dragRef.current = { id: item.id, kind, x: event.clientX, shift: 0, moved: false };
  };
  const beginPlacing = (event: ReactPointerEvent, item: Item) => {
    if (phone || event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    event.preventDefault();
    placingRef.current = { id: item.id, day: null, x: event.clientX, y: event.clientY };
    setPlacing(placingRef.current);
  };
  const onBarKey = (event: ReactKeyboardEvent, item: Item) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault(); event.stopPropagation();
    const shift = event.key === 'ArrowLeft' ? -1 : 1;
    if (event.shiftKey) { if (canStretch(item)) save(item, 'end', shift); } else if (!item.checked) save(item, 'move', shift);
  };
  const open_ = (event: { metaKey: boolean; ctrlKey: boolean }, item: Item) => {
    if (suppressClick.current) return;
    if ((event.metaKey || event.ctrlKey) && !item.checked) useStore.getState().toggleSelection(item.id);
    else onOpen(item.id);
  };
  /* Adding: the page's own project or tag, the group's section or project, and a day. */
  const addTo = (group: { id: string }, day: Date) => {
    if (!onAddTaskTo) return;
    const base: TaskPlacement = pageProject ? { projectId: pageProject } : viewKey === 'inbox' ? { projectId: snapshot.user?.inbox_project_id } : {};
    if (viewKey.startsWith('label:')) base.labels = [viewKey.slice(6)];
    if (groupBy === 'section' && group.id) base.sectionId = group.id;
    if (groupBy === 'project' && group.id && !base.projectId) base.projectId = group.id;
    onAddTaskTo({ ...base, date: toApiDate(day) });
  };
  const [hoverAdd, setHoverAdd] = useState<{ group: string; day: Date } | null>(null);
  const dayAt = (event: { clientX: number; currentTarget: HTMLElement }) => addDays(start, Math.max(0, Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left) / W)));
  const [naming, setNamingState] = useState<string | null>(null);
  const namingRef = useRef<string | null>(null);
  const setNaming = (value: string | null) => { namingRef.current = value; setNamingState(value); };
  /* Enter and the blur that follows it both end the field: only the first one counts. */
  const addSection = (name: string) => {
    if (namingRef.current === null) return;
    const trimmed = name.trim();
    setNaming(null);
    if (!trimmed || !pageProject) return;
    const count = Object.values(snapshot.sections).filter((section) => section.project_id === pageProject && !section.is_deleted && !section.is_archived).length;
    void useStore.getState().createSection(pageProject, count, trimmed)
      .catch(() => useStore.getState().toast(t('calendar.failed'), undefined, { tone: 'error' }));
  };

  const toggle = (item: Item) => { completionTick(item); void useStore.getState().toggleTask(item.id); };
  const fold = (id: string) => setOpen((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  /* ---- Drawing ---- */
  const fmt = (day: Date) => intlDate(locale, { day: 'numeric', month: 'short' }).format(day);
  const clock = (day: Date) => intlDate(locale, { hour: 'numeric', minute: '2-digit', hour12: prefs.hour12 }).format(day);
  const tint = (item: Item) => isUncompletable(item) ? 'var(--muted)' : options.coloration === 'priority' ? `var(--p${toDisplayPriority(item.priority)})`
    : options.coloration === 'project' ? colorValue(snapshot.projects[item.project_id]?.color)
      : colorValue(Object.values(snapshot.labels).find((label) => item.labels.includes(label.name) && !label.name.startsWith('est-'))?.color);
  const datesOf = (span: TimelineSpan) => span.kind === 'range' && !isSameDay(span.start, span.end) ? `${fmt(span.start)} → ${fmt(span.end)}` : fmt(span.start);
  const shiftOf = (item: Item) => (drag && drag.id === item.id && drag.moved ? drag : null);
  const liveSpan = (item: Item): TimelineSpan | null => {
    const span = timelineSpan(item);
    const live = shiftOf(item);
    if (!span || !live || live.shift === 0) return span;
    if (live.kind === 'move') return { ...span, start: addDays(span.start, live.shift), end: addDays(span.end, live.shift) };
    const end = addDays(span.end, live.shift);
    return { ...span, kind: 'range', end: differenceInCalendarDays(end, span.start) < 0 ? span.start : end };
  };
  const widthOf = (span: TimelineSpan) => Math.max(W - 6, (differenceInCalendarDays(span.end, span.start) + 1) * W - 6);

  const lane = (row: Row) => {
    const { item, parent } = row;
    const span = liveSpan(item);
    const kids = kidsOf(item);
    const done = kids.filter((kid) => kid.checked).length;
    const late = timelineLateDays(item, today);
    const color = tint(item);
    const parts: JSX.Element[] = [];
    /* An undated subtask shares its parent's window: a dashed line, not a bar. */
    if (!span) {
      const window = parent && timelineSpan(parent);
      if (window && row.depth > 0) parts.push(<span key="inherit" className="tl-inherit" style={{ left: x(window.start) + 3, width: widthOf(window), '--event-color': tint(parent) } as CSSProperties} aria-hidden="true" />);
      return parts;
    }
    const label = `${displayTaskContent(item)}, ${datesOf(span)}`;
    if (span.kind === 'deadline') {
      parts.push(<button key="marker" type="button" className={`tl-marker ${late ? 'is-late' : ''} ${item.checked ? 'is-completed' : ''}`}
        style={{ left: x(span.start) + W / 2 - 11 }} aria-label={label} title={label}
        onPointerDown={(event) => begin(event, item, 'move')} onClick={(event) => open_(event, item)} onKeyDown={(event) => onBarKey(event, item)}>
        <Icon name="deadline" size="sm" />
      </button>);
      if (!phone) parts.push(<span key="after" className={`tl-after ${late ? 'is-late' : ''} ${item.checked ? 'is-completed' : ''}`} style={{ left: x(span.start) + W / 2 + 16 }}>
        <b>{displayTaskContent(item)}</b>{late ? <span>{tt('late', { count: late })}</span> : null}</span>);
    } else {
      const width = widthOf(span);
      const thin = scale === 'quarter';
      const roomy = !phone && !thin && width >= 96;
      const time = hasTime(item.due) ? clock(dueDate(item)!) : '';
      const estimate = estimateOf(item);
      const meta = [time, kids.length ? `${done}/${kids.length}` : ''].filter(Boolean).join(' · ');
      const live = shiftOf(item);
      parts.push(<div key="bar" data-timeline-task={item.id}
        className={`calendar-card tl-bar ${span.kind === 'day' ? 'is-day' : ''} ${thin ? 'is-thin' : ''} ${item.checked ? 'is-completed' : ''} ${late ? 'is-late' : ''} ${picked.includes(item.id) ? 'is-picked' : ''} ${live ? 'is-dragging' : ''}`}
        style={{ '--event-color': color, '--tl-progress': kids.length ? `${(done / kids.length) * 100}%` : '0%', left: x(span.start) + 3, width } as CSSProperties}>
        <button type="button" className="tl-hit" aria-label={label} title={phone ? undefined : label}
          onPointerDown={(event) => begin(event, item, 'move')} onClick={(event) => open_(event, item)} onKeyDown={(event) => onBarKey(event, item)} />
        {kids.length > 0 && <span className="tl-progress" aria-hidden="true" />}
        {roomy && <span className="tl-label">{displayTaskContent(item)}</span>}
        {roomy && meta && <small className="tl-meta">{meta}</small>}
        {!thin && item.due?.is_recurring && <Icon name="repeat" size="sm" className="tl-repeat" />}
        {!thin && span.kind === 'range' && <span className="tl-cap" aria-hidden="true"><Icon name="deadline" size="sm" /></span>}
        {!phone && canStretch(item) && <span className="tl-stretch" role="presentation" title={tt('resize')} onPointerDown={(event) => begin(event, item, 'end')} />}
      </div>);
      /* A short bar says what it cannot hold to its right: late days, time, estimate. */
      const after = [late ? tt('late', { count: late }) : '', ...(roomy ? [] : [meta, !phone && !item.checked && estimate ? formatDuration(estimate, locale) : ''])].filter(Boolean).join(' · ');
      /* A bar too short for its title carries it on its right, as Gantt charts do. */
      const outside = !roomy && !phone ? displayTaskContent(item) : '';
      if (after || outside) parts.push(<span key="after" className={`tl-after ${late ? 'is-late' : ''} ${item.checked ? 'is-completed' : ''}`} style={{ left: x(span.start) + 3 + width + 6 }}>
        {outside && <b>{outside}</b>}{after && <span>{after}</span>}</span>);
      if (live && live.shift !== 0) {
        const origin = timelineSpan(item)!;
        parts.push(<span key="ghost" className="tl-ghost" style={{ left: x(origin.start) + 3, width: widthOf(origin) }} aria-hidden="true" />);
      }
    }
    for (const day of forecast.get(item.id) ?? []) {
      parts.push(<span key={`f${day.getTime()}`} className="tl-forecast" style={{ left: x(day) + 3, width: W - 6, '--event-color': color } as CSSProperties} aria-hidden="true"><Icon name="repeat" size="sm" /></span>);
    }
    return parts;
  };

  const nameCell = (row: Row) => {
    const { item, depth } = row;
    const kids = kidsOf(item);
    const done = kids.filter((kid) => kid.checked).length;
    const estimate = estimateOf(item);
    const expandable = showSubtasks && kids.length > 0;
    const title = displayTaskContent(item);
    const note = kids.length ? `${done}/${kids.length}` : estimate && !item.checked ? formatDuration(estimate, locale) : '';
    return <div className="tl-name" style={{ '--tl-depth': depth } as CSSProperties}>
      {expandable
        ? <button type="button" className="tl-caret iconbtn" aria-expanded={open.has(item.id)} aria-label={t(open.has(item.id) ? 'task.foldSubtasks' : 'task.unfoldSubtasks')} onClick={() => fold(item.id)}><Icon name="caret" size="sm" /></button>
        : null}
      {!phone && <button type="button" className={`check p${toDisplayPriority(item.priority)} ${item.checked ? 'checked' : ''}`} role="checkbox" aria-checked={item.checked} aria-label={title}
        disabled={isUncompletable(item)} onClick={() => toggle(item)}>{item.checked && <Icon name="check" size="sm" />}</button>}
      <button type="button" className={`tl-title ${item.checked ? 'is-done' : ''}`} title={title} onClick={(event) => open_(event, item)}>{title}</button>
      {!phone && groupBy === 'project' && depth === 0 && <span className="tl-project" aria-hidden="true" style={{ color: colorValue(snapshot.projects[item.project_id]?.color) }}>#</span>}
      {!phone && note && <small>{note}</small>}
    </div>;
  };

  const minutes = (list: Item[]) => list.reduce((sum, item) => sum + (item.checked ? 0 : estimateOf(item) ?? 0), 0);
  const months = days.filter((day, i) => (i === 0 && day.getDate() < 22) || day.getDate() === 1);
  const heldItem = drag?.moved && drag.shift !== 0 ? snapshot.items[drag.id] : null;
  const heldSpan = heldItem && liveSpan(heldItem);
  const status = heldItem && heldSpan ? `${displayTaskContent(heldItem)} · ${datesOf(heldSpan)}`
    : placing?.day ? `${displayTaskContent(snapshot.items[placing.id] ?? ({ content: '' } as Item))} · ${fmt(placing.day)}` : '';
  const style = { '--tl-name': `${NAME_W}px`, '--tl-day': `${W}px`, '--tl-view': `${view.width}px` } as CSSProperties;

  /* On a project page the controls sit on the views' row (ProjectViewTabs), the month in the corner. */
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { setSlot(phone ? null : document.getElementById('vtabs-tools')); }, [phone]);
  const monthLabel = intlDate(locale, { month: 'long', year: 'numeric' }).format(placed.length && view.width ? middle : today);
  const navigation = (
      <div className="calendar-navigation tl-navigation">
        <div className="segmented small tl-scales" role="group" aria-label={t('timeline.scale')}>
          {TIMELINE_SCALES.map((option: TimelineScale) => (
            <button key={option} type="button" aria-pressed={scale === option}
              onClick={() => useStore.getState().setViewPrefs(viewKey, { calendar: { ...options, timelineScale: option } })}><small>{t(`timeline.${option}`)}</small></button>
          ))}
        </div>
        <button type="button" className="iconbtn tl-step" aria-label={t('calendar.previous')} onClick={() => step(-1)}><Icon name="arrow-left" size="sm" /></button>
        <button type="button" className="btn" onClick={frameToday}>{t('calendar.today')}</button>
        <button type="button" className="iconbtn tl-step" aria-label={t('calendar.next')} onClick={() => step(1)}><Icon name="arrow-right" size="sm" /></button>
        <button type="button" className="btn" aria-expanded={tray} onClick={() => setTray((value) => !value)}>{t('calendar.noDate', { count: undated.length })}<Icon name="sidebar" size="sm" /></button>
      </div>
  );

  return <section className={`calendar timeline is-${scale} ${phone ? 'is-phone' : ''} ${slot ? 'has-slot' : ''}`} aria-label={t('toolbar.timeline')}>
    {slot ? createPortal(navigation, slot) : <div className="calendar-toolbar">{navigation}</div>}
    <div className={`calendar-body tl-body ${drag?.moved || placing ? 'is-dragging' : ''}`}>
      {groups.length === 0 ? <div className="tl-empty">
        <Icon name="timeline" size="lg" />
        <h3>{tt('emptyTitle')}</h3>
        <p>{tt('emptyText')}</p>
        {onAddTaskTo && <button type="button" className="btn" onClick={() => addTo({ id: '' }, today)}><Icon name="plus" size="sm" />{t('nav.addTaskHere')}</button>}
      </div> : <div className="tl-scroll" ref={scroll} style={style}>
        <div className="tl-canvas" ref={canvas} style={{ width: NAME_W + range.days * W }}>
          <div className="tl-grid" aria-hidden="true" style={{ left: NAME_W, width: range.days * W }}>
            {placing?.day && <span className="tl-drop" style={{ left: x(placing.day), width: W }} />}
            <span className="tl-today" style={{ left: x(today) + W / 2 }} />
          </div>
          <div className={`tl-head ${scale === 'weeks' ? 'no-months' : ''}`}>
            <div className="tl-corner"><h2>{monthLabel}</h2></div>
            {scale !== 'weeks' && <div className="tl-months">{months.map((day) => <span key={day.getTime()} style={{ left: x(day) }}>{intlDate(locale, { month: 'long' }).format(day)}</span>)}</div>}
            <div className="tl-days">{days.map((day) => {
              if (scale === 'quarter' && day.getDay() !== 1) return null;
              const now = isSameDay(day, today);
              const weekend = day.getDay() === 0 || day.getDay() === 6;
              const label = scale === 'weeks'
                ? <>{phone ? intlDate(locale, { weekday: 'narrow' }).format(day) : intlDate(locale, { weekday: 'short' }).format(day)} <time className={now ? 'is-today' : ''}>{day.getDate()}</time></>
                : scale === 'month' ? <time className={now ? 'is-today' : ''}>{day.getDate()}</time> : <>{fmt(day)}</>;
              return <span key={day.getTime()} className={`${now ? 'is-today' : ''} ${weekend ? 'is-weekend' : ''}`} style={{ left: x(day), width: scale === 'quarter' ? 7 * W : W }}>{label}</span>;
            })}</div>
          </div>
          {groups.map((group) => <div key={group.id} className="tl-group">
            <div className="tl-ghead">
              <div className="tl-gname">
                <span className="gname" title={group.name}>{group.name}</span>
                {group.items.length > 0 && <span className="gstats">
                  <span className="gcount">{t('metrics.tasks', { count: group.items.filter((item) => !item.checked).length })}</span>
                  {minutes(group.items) > 0 && <span className="gtime">{formatDuration(minutes(group.items), locale)}</span>}
                </span>}
              </div>
            </div>
            {group.items.flatMap((item) => rowsOf(item, 0)).map((row) => (
              <div key={row.item.id} className={`tl-row ${row.depth ? 'is-sub' : ''} ${picked.includes(row.item.id) ? 'is-picked' : ''} ${row.item.checked ? 'is-completed' : ''}`}>
                {nameCell(row)}
                <div className="tl-lane">{lane(row)}</div>
              </div>
            ))}
            {onAddTaskTo && <div className="tl-row tl-addrow">
              <div className="tl-name"><button type="button" className="addline tl-add" onClick={() => addTo(group, today)}><Icon name="plus" size="sm" />{t('nav.addTaskHere')}</button></div>
              {!phone && <div className="tl-lane tl-addlane" aria-hidden="true"
                onPointerMove={(event) => { const day = dayAt(event); if (!hoverAdd || hoverAdd.group !== group.id || !isSameDay(hoverAdd.day, day)) setHoverAdd({ group: group.id, day }); }}
                onPointerLeave={() => setHoverAdd(null)} onClick={(event) => addTo(group, dayAt(event))}>
                {hoverAdd?.group === group.id && <span className="tl-addday" style={{ left: x(hoverAdd.day) + 3, width: W - 6 }}><Icon name="plus" size="sm" /></span>}
              </div>}
            </div>}
          </div>)}
          {groupBy === 'section' && pageProject && onAddTaskTo && <div className="tl-ghead tl-addsection">
            <div className="tl-gname">{naming === null
              ? <button type="button" className="addline" onClick={() => setNaming('')}><Icon name="plus" size="sm" />{t('section.add')}</button>
              : <form onSubmit={(event) => { event.preventDefault(); addSection(naming); }}>
                <input autoFocus className="addsection-field" value={naming} placeholder={t('section.name')} aria-label={t('section.name')}
                  onChange={(event) => setNaming(event.target.value)}
                  onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Escape') { event.preventDefault(); setNaming(null); } }}
                  onBlur={() => addSection(naming)} />
              </form>}</div>
          </div>}
        </div>
      </div>}
      {tray && <aside className="calendar-undated" aria-label={t('calendar.undated')}>
        <header><h3>{t('calendar.undated')} <small>{undated.length}</small></h3><button type="button" className="iconbtn" aria-label={t('calendar.close')} onClick={() => setTray(false)}><Icon name="close" size="sm" /></button></header>
        {!phone && <p className="calendar-drag-hint"><Icon name="drag" size="sm" />{tt('dragHint')}</p>}
        <div className="calendar-undated-list">{undated.map((item) => <article key={item.id}
          className={`calendar-card calendar-undated-card ${placing?.id === item.id ? 'is-dragging' : ''}`} style={{ '--event-color': tint(item) } as CSSProperties}
          onPointerDown={(event) => beginPlacing(event, item)}>
          {!phone && <span className="calendar-grip" aria-hidden="true"><Icon name="drag" size="sm" /></span>}
          <div className="calendar-card-body">
            <div className="calendar-card-heading">
              <button type="button" className={`check p${toDisplayPriority(item.priority)}`} role="checkbox" aria-checked={false} aria-label={displayTaskContent(item)} disabled={isUncompletable(item)} onClick={() => toggle(item)} />
              <button type="button" className="calendar-card-title" onClick={() => onOpen(item.id)}>{displayTaskContent(item)}</button>
            </div>
            {estimateOf(item) ? <small><Icon name="clock" size="sm" />{formatDuration(estimateOf(item)!, locale)}</small> : null}
          </div>
          <button type="button" className="calendar-schedule" aria-label={t('calendar.move', { title: displayTaskContent(item) })}
            onClick={() => void scheduleCalendarTask(item.id, today, null).catch(() => useStore.getState().toast(t('calendar.failed'), undefined, { tone: 'error' }))}>
            <Icon name="calendar" size="sm" />
          </button>
        </article>)}
        {undated.length === 0 && <p className="empty">{t('calendar.empty')}</p>}</div>
      </aside>}
    </div>
    {status && <div className="calendar-drag-status" role="status">{status}</div>}
  </section>;
}
