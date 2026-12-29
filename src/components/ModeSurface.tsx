import { LoadRing } from './LoadRing';
import { reorderRelative } from '@/domain/order';
import { SectionMenu } from './SectionMenu';
import { useDataSnapshot } from '@/hooks/useDataSnapshot';
import { useBoardSelection } from '@/hooks/useBoardSelection';
import { type Step } from '@/domain/steps';
import { TableSurface } from './TableSurface';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useDndMonitor, useDraggable, useDroppable } from '@dnd-kit/core';
import { SectionName, TaskGroup } from './TaskGroup';
import { Icon } from './Icon';
import { DraggableTask } from './dnd/DraggableTask';
import { useT } from '@/hooks/useT';
import { useStore } from '@/store/store';
import type { DisplayMode, GroupKey, Item, SortKey } from '@/domain/types';
import { groupItems, sortItems } from '@/store/selectors';
import { formatRelativeDay } from '@/domain/dates';
import { differenceInCalendarWeeks } from 'date-fns';
import { formatDuration } from '@/domain/estimates';
import { summariseLoad } from '@/domain/load';
import { Droppable } from './dnd/Droppable';
import { RowListContext } from './dnd/RowList';
import { groupDropTarget, isGroupProperty, type DropTarget, type RowOrder } from '@/domain/dnd';
import type { TranslationKey } from '@/i18n';
import { intlDate } from '@/lib/intl';

interface ModeSurfaceProps {
  items: Item[];
  childrenOf: (id: string) => Item[];
  mode: DisplayMode;
  group: GroupKey;
  sort: SortKey;
  onOpen: (id: string) => void;
  showProject?: boolean;
  /**
   * What a column of the current grouping means as a place to add a task,
   * where it means anything: a project column is a project, a tag column is a
   * tag, a priority column is not a place and gets no line. The page decides,
   * because only the page knows what it grouped.
   */
  addToGroup?: (groupKey: string) => (() => void) | undefined;
  /** Which of Todoist's orders "manual" reads here; a week reads the other one. */
  order?: RowOrder;
  /** The page's view, so a card put in a place by hand turns its sort to manual. */
  viewKey?: string;
  /** Board columns come from sections when a project supplies them. */
  boardColumns?: Array<{
    id: string;
    title: string;
    items: Item[];
    /** A filter query can have a different set of matching children in each column. */
    childrenOf?: (id: string) => Item[];
    dropTarget?: DropTarget;
    /** Adds a task straight into this column, from the end of it. */
    onAddTask?: () => void;
    /** A day column knows its capacity, and shows its load against it. */
    capacityMinutes?: number | null;
    /** Quick is blue, as it is in a list; its cards say which section they come from. Late is red. */
    accent?: 'quick' | 'late';
    /** A link at the end of the column's heading, such as "Move all to today". */
    action?: ReactNode;
    /** A column that is a real section can be renamed from its heading. */
    onRename?: (name: string) => void;
    onDelete?: () => void;
  }>;
  /**
   * Makes a section at the end of the board, from a column of its own after
   * the last one (#108). Only a project's board, grouped by its sections,
   * has sections to add to.
   */
  onAddSection?: (name: string) => Promise<void> | void;
  /**
   * Groups a list leads with, above whatever it was grouped by (the Quick
   * group, #154). A board has no such lead, and never draws one.
   */
  lead?: ReactNode;
  /** A row that sits first in the first group of a list, before its tasks (the note for Todoist's people). */
  firstGroupLead?: ReactNode;
  /** Show a shortcut back to the current day on the Upcoming board. */
  todayColumnId?: string;
  /** Fixed groups shown before the date groups on Upcoming. */
  leadingGroups?: Array<{ id: string; title: string; items: Item[]; action?: ReactNode; accent?: 'late' | 'quick' }>;
}

/**
 * Renders the same set of tasks the way the current mode asks for.
 *
 * List is the mode for scanning and administering, Board shows columns, and
 * Calendar places dated work on a month grid. A task carries the same
 * information and the same hover controls in every one of them.
 */
export function ModeSurface(props: ModeSurfaceProps) {
  const { mode } = props;
  if (mode === 'table') return <GroupedTable {...props} />;
  if (mode === 'board') return <BoardSurface key={`${props.viewKey ?? 'board'}:${props.group}`} {...props} />;
  return <ListSurface {...props} />;
}

function useGrouped(props: ModeSurfaceProps) {
  const workspaceOrder = useStore((s) => s.prefs.workspaceOrder);
  const { t, locale } = useT();
  const snapshot = useDataSnapshot();
  const { items, group, sort, childrenOf, order, viewKey } = props;

  return useMemo(() => {
    const sorted = sortItems(items, sort, childrenOf, order, snapshot, workspaceOrder);
    const grouped = groupItems(sorted, group, snapshot, {
      step: (step) => t(`step.${step}`),
      none: t('common.none'),
      overdue: viewKey?.startsWith('filter:') ? t('filters.overdueGroup') : undefined,
      noProject: t('nav.inbox'),
      noSection: t('group.noSection'),
      noEstimate: t('metrics.noEstimates'),
      noLabel: t('common.none'),
      unassigned: t('detail.unassigned'),
      unavailable: t('assignee.unavailable'),
      priority: (p) => t(`common.p${p}` as TranslationKey),
      day: (d) => (d ? formatRelativeDay(d, locale) : t('common.none')),
      week: (monday) => {
        const weeks = differenceInCalendarWeeks(monday, new Date(), { weekStartsOn: 1 });
        if (weeks === 0) return t('group.thisWeek');
        if (weeks === 1) return t('date.nextWeek');
        return t('group.weekOf', {
          date: intlDate(locale, { day: 'numeric', month: 'short' }).format(monday),
        });
      },
      month: (first) => {
        const name = intlDate(locale, { month: 'long', year: 'numeric' }).format(first);
        return name.charAt(0).toUpperCase() + name.slice(1);
      },
      year: (first) => String(first.getFullYear()),
      scheduled: t('section.scheduled'),
      available: t('section.available'),
    });
    return [...(props.leadingGroups ?? []).map((g) => ({ key: g.id, title: g.title, items: g.items })), ...grouped];
  }, [items, group, sort, childrenOf, order, viewKey, snapshot, t, locale, props.leadingGroups, workspaceOrder]);
}

function GroupedTable(props: ModeSurfaceProps) {
  const groups = useGrouped(props);
  /* A page that has buckets of its own (My week's late, quick, today and
     anytime) draws them in a table as it does in a board, when nothing else
     was asked for. */
  if (props.boardColumns && props.group === 'none') {
    return <TableSurface viewKey={props.viewKey ?? 'table'} childrenOf={props.childrenOf} onOpen={props.onOpen}
      groups={props.boardColumns.map((column) => ({ title: column.title, items: column.items,
        childrenOf: props.childrenOf, onOpen: props.onOpen, onAddTask: column.onAddTask ?? props.addToGroup?.(column.id),
        actions: column.action, reorderable: props.order }))} />;
  }
  return <TableSurface viewKey={props.viewKey ?? 'table'} childrenOf={props.childrenOf} onOpen={props.onOpen}
    groups={groups.length ? groups.map((group) => ({ title: group.title || undefined, items: group.items,
      childrenOf: props.childrenOf, onOpen: props.onOpen, onAddTask: props.addToGroup?.(group.key),
      actions: props.leadingGroups?.find((g) => g.id === group.key)?.action,
      reorderable: props.order })) : [{ items: [], childrenOf: props.childrenOf, onOpen: props.onOpen,
        onAddTask: props.addToGroup?.('none') }]} />;
}

function ListSurface(props: ModeSurfaceProps) {
  const { t } = useT();
  const groups = useGrouped(props);

  if (props.group !== 'step' && props.items.length === 0 && !props.leadingGroups?.some((g) => g.items.length) && !props.lead && !props.firstGroupLead) {
    return <p className="empty">{t('task.noTasks')}</p>;
  }

  return (
    <div className="mode">
      {props.lead}
      {groups.length === 0 && props.firstGroupLead}
      {groups.map((group, index) => (
        <TaskGroup
          reorderable={props.group === 'step' ? props.order ?? 'project' : undefined}
          viewKey={props.viewKey}
          keepWhenEmpty={props.group === 'step'}
          dropTarget={props.group === 'step' ? { kind: 'step', step: group.key as Step } : undefined}
          showSection={props.group === 'step'}
          key={group.key}
          lead={index === 0 ? props.firstGroupLead : undefined}
          title={group.title || undefined}
          actions={props.leadingGroups?.find((g) => g.id === group.key)?.action}
          accent={props.leadingGroups?.find((g) => g.id === group.key)?.accent}
          items={group.items}
          childrenOf={props.childrenOf}
          onOpen={props.onOpen}
          showProject={props.showProject}
          onAddTask={props.addToGroup?.(group.key)}
        />
      ))}
    </div>
  );
}

/**
 * The cards of one column. It scrolls on its own when the column is taller than
 * the board. The heading and "Add task" keep the column's grey, and the cards
 * are cut at the edge of a tray with small rounded corners (#300).
 */
function ColumnBody({ children }: { children: ReactNode }) {
  return <div className="colbody"><div className="colcards">{children}</div></div>;
}

/** A board column is never narrower than 272px, Todoist's own width, so a wide screen shows as many columns as Todoist does (#279). */
const COLUMN_MIN = 272;
/** Nor wider than this, past which a column stops reading as a column. They
 *  stretch between the two so that a whole number of them fills the page (#99). */
const COLUMN_MAX = 340;
/** How much of the next column a phone's board shows beside the one in front. */
const PHONE_PEEK = 28;
/** How close to the board's edge a held card has to be to turn the page. */
const EDGE_ZONE = 48;
/** How long it is held there before the first turn, and between the next ones. */
const EDGE_DWELL_MS = 450;
const EDGE_REPEAT_MS = 900;

const columnGap = (board: HTMLElement): number =>
  parseFloat(getComputedStyle(board).columnGap || '16') || 16;

const childPosition = (child: HTMLElement, board: HTMLElement) => child.offsetLeft - board.offsetLeft;
const columnIndex = (board: HTMLElement) => {
  const children = Array.from(board.children) as HTMLElement[];
  // The final page may be clamped before its left edge reaches the viewport.
  const maxScroll = board.scrollWidth - board.clientWidth;
  if (window.matchMedia('(max-width:720px)').matches && maxScroll > 1 && board.scrollLeft >= maxScroll - 1) {
    return Math.max(0, children.length - 1);
  }
  let result = 0;
  children.forEach((child, index) => { if (childPosition(child, board) <= board.scrollLeft + 2) result = index; });
  return result;
};

function BoardSurface(props: ModeSurfaceProps) {
  const { t, locale } = useT();
  const groups = useGrouped(props);
  const draggingId = useStore((s) => s.draggingTaskId);
  const selected = useStore((s) => s.selection);
  const movingIds = draggingId ? (selected.includes(draggingId) ? selected : [draggingId]) : [];
  // Columns derived from a grouping are not drop destinations: dropping onto
  // "priority" or "tag" has no single unambiguous meaning.
  const columns: NonNullable<ModeSurfaceProps['boardColumns']> =
    props.boardColumns ??
    groups.map((g) => ({ id: g.key, title: g.title || t('common.all'), items: g.items,
      action: props.leadingGroups?.find((entry) => entry.id === g.key)?.action,
      accent: props.leadingGroups?.find((entry) => entry.id === g.key)?.accent,
      dropTarget: groupDropTarget(props.group, g.key) }));

  const boardRef = useRef<HTMLDivElement>(null);
  const storageKey = `enhanced:board-collapse:${JSON.stringify([props.viewKey ?? 'board', props.group])}`;
  const [collapsed, setCollapsed] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
    } catch { return []; }
  });
  const setColumnCollapsed = (id: string, value: boolean) => {
    setCollapsed((previous) => {
      const next = value ? [...new Set([...previous, id])] : previous.filter((entry) => entry !== id);
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Storage can be disabled. */ }
      return next;
    });
    requestAnimationFrame(() => boardRef.current?.querySelector<HTMLButtonElement>(`[data-collapse-id="${CSS.escape(id)}"]`)?.focus());
  };
  const hasCollapsed = columns.some((column) => collapsed.includes(column.id));
  const [sectionDragPreview, setSectionDragPreview] = useState<{ id: string; x: number; y: number; over: string | null } | null>(null);
  const sectionIds = columns.filter((column) => column.onRename).map((column) => column.id);
  const position = sectionDragPreview?.over?.match(/^section-slot:(.+):(before|after)$/);
  const from = sectionDragPreview ? sectionIds.indexOf(sectionDragPreview.id) : -1;
  const next = sectionDragPreview && position
    ? reorderRelative(sectionIds, sectionDragPreview.id, position[1], position[2] as 'before' | 'after') : sectionIds;
  const to = sectionDragPreview ? next.indexOf(sectionDragPreview.id) : -1;
  const draggedWidth = () => {
    const board = boardRef.current;
    const index = columns.findIndex((column) => column.id === sectionDragPreview?.id);
    const child = board?.children.item(index) as HTMLElement | null;
    return (child?.offsetWidth ?? 0) + (board ? columnGap(board) : 0);
  };
  const placeholderShift = () => {
    const board = boardRef.current;
    if (!board || from < 0 || to < 0 || from === to) return 0;
    const start = columns.findIndex((column) => column.id === sectionIds[from]);
    const end = columns.findIndex((column) => column.id === sectionIds[to]);
    const a = board.children.item(start) as HTMLElement | null;
    const b = board.children.item(end) as HTMLElement | null;
    if (!a || !b) return 0;
    return b.offsetLeft - a.offsetLeft + (to > from ? b.offsetWidth - a.offsetWidth : 0);
  };
  const columnShift = (id: string) => {
    if (!sectionDragPreview || from < 0 || to < 0 || id === sectionDragPreview.id) return 0;
    const index = sectionIds.indexOf(id);
    const stride = draggedWidth();
    if (from < to && index > from && index <= to) return -stride;
    if (from > to && index >= to && index < from) return stride;
    return 0;
  };
  const selectionBox = useBoardSelection(boardRef);
  const beforeAddScroll = useRef(0);
  const [reach, setReach] = useState({ left: false, right: false });
  /** Which column is in front, for the dots under a phone's board (#295). */
  const [at, setAt] = useState(0);
  /* How many columns make a page, and how wide each one is so that exactly
     that many fill the board: no column is ever half on screen (#99). */
  const [page, setPage] = useState<{ count: number; width: number } | null>(null);

  /* The arrows are shown only when the board actually overflows, and each
     one goes dark at its end. Measured from the scroll position rather than
     counted, because how many columns fit depends on the window. */
  /* The column that adds a section is a column like the others as far as the
     page is concerned: it takes a whole place, never half of one (#99). */
  const slots = columns.length + (props.onAddSection ? 1 : 0);
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const measure = () => {
      const gap = columnGap(board);
      const available = board.clientWidth;
      const fit = Math.max(1, Math.floor((available + gap) / (COLUMN_MIN + gap)));
      const count = Math.min(fit, slots);
      /* On a phone one column is the page, and the next one shows its edge so
         that a swipe is the obvious thing to do (#295). */
      const peek = count === 1 && slots > 1 && available <= 720 ? PHONE_PEEK : 0;
      const width = Math.min(COLUMN_MAX, (available - (count - 1) * gap - peek) / count);
      setPage((was) => (was?.count === count && Math.abs(was.width - width) < 0.5 ? was : { count, width }));
      setAt(columnIndex(board));
      const max = board.scrollWidth - board.clientWidth;
      setReach({ left: board.scrollLeft > 1, right: board.scrollLeft < max - 1 });
      /* A column is as tall as the room left under the page header, and scrolls
         inside itself beyond that, its heading kept in view (#300). */
      const screen = board.closest<HTMLElement>('.screen');
      if (screen) {
        const top = board.getBoundingClientRect().top - screen.getBoundingClientRect().top + screen.scrollTop;
        /* On a phone the tab bar and the page dots stand over the bottom of the screen. */
        const below = window.matchMedia('(max-width:720px)').matches ? 120 : 52;
        board.style.setProperty('--board-h', `${Math.max(320, screen.clientHeight - top - below)}px`);
      }
    };
    measure();
    board.addEventListener('scroll', measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    const page = board.closest('.page');
    if (page) observer.observe(page);
    return () => {
      board.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, [slots, collapsed]);

  /** Turns a whole page: the next columns take exactly the place of these. */
  const step = (direction: -1 | 1) => {
    const board = boardRef.current;
    if (!board || !page) return;
    const at = columnIndex(board);
    const index = Math.max(0, Math.min(board.children.length - 1, at + direction * page.count));
    const target = board.children.item(index) as HTMLElement | null;
    if (target) board.scrollTo({ left: childPosition(target, board), behavior: 'smooth' });
  };

  /* A card held at the board's edge turns the page, once, then again every
     so often while it stays there — the drag's own way to reach a column
     that is not on screen, at a pace a drop can still be aimed at. */
  const edgeTimer = useRef<number | null>(null);
  const edgeSide = useRef<-1 | 0 | 1>(0);
  const stopTurning = () => {
    if (edgeTimer.current !== null) window.clearTimeout(edgeTimer.current);
    edgeTimer.current = null;
    edgeSide.current = 0;
  };
  const stepRef = useRef(step);
  stepRef.current = step;
  useDndMonitor({
    onDragStart(event) {
      if (event.active.data.current?.surface === 'board-section') setSectionDragPreview({ id: String(event.active.id).slice('section:'.length), x: 0, y: 0, over: null });
    },
    onDragOver(event) {
      if (event.active.data.current?.surface === 'board-section') setSectionDragPreview((current) => current ? { ...current, over: event.over ? String(event.over.id) : null } : null);
    },
    onDragMove(event) {
      if (event.active.data.current?.surface === 'board-section') setSectionDragPreview((current) => current ? { ...current, x: event.delta.x, y: event.delta.y } : null);
      const board = boardRef.current;
      const start = event.activatorEvent as PointerEvent | null;
      if (!board || !start || typeof start.clientX !== 'number') return;
      const x = start.clientX + event.delta.x;
      const y = start.clientY + event.delta.y;
      const rect = board.getBoundingClientRect();
      const inside = y >= rect.top && y <= rect.bottom;
      const side: -1 | 0 | 1 = !inside ? 0
        : x <= rect.left + EDGE_ZONE && board.scrollLeft > 1 ? -1
        : x >= rect.right - EDGE_ZONE && board.scrollLeft < board.scrollWidth - board.clientWidth - 1 ? 1
        : 0;
      if (side === edgeSide.current) return;
      stopTurning();
      edgeSide.current = side;
      if (side === 0) return;
      const turn = () => {
        stepRef.current(side);
        edgeTimer.current = window.setTimeout(turn, EDGE_REPEAT_MS);
      };
      edgeTimer.current = window.setTimeout(turn, EDGE_DWELL_MS);
    },
    onDragEnd: () => { stopTurning(); setSectionDragPreview(null); },
    onDragCancel: () => { stopTurning(); setSectionDragPreview(null); },
  });
  useEffect(() => stopTurning, []);

  if (slots === 0) return <p className="empty">{t('task.noTasks')}</p>;

  return (
    /* A board runs past the reading measure, to the right; what is read
       above it does not. */
    <div className="mode">
      {(reach.left || reach.right || hasCollapsed) && (
        <div className="boardnav">
          {hasCollapsed && <button className="btn quiet sm" onClick={() => {
            const first = columns.find((column) => collapsed.includes(column.id));
            setCollapsed([]);
            try { localStorage.removeItem(storageKey); } catch { /* Storage can be disabled. */ }
            if (first) requestAnimationFrame(() => boardRef.current?.querySelector<HTMLButtonElement>(`[data-collapse-id="${CSS.escape(first.id)}"]`)?.focus());
          }}>{t('board.expandAll')}</button>}
          <span className="pager">
            <button
              className="iconbtn"
              aria-label={t('board.previous')}
              title={t('board.previous')}
              disabled={!reach.left}
              onClick={() => step(-1)}
            >
              <Icon name="arrow-left" size="sm" />
            </button>
            {props.todayColumnId && (
              <button className="btn quiet sm" onClick={() => {
                const board = boardRef.current;
                const index = columns.findIndex((column) => column.id === props.todayColumnId);
                const column = board?.children.item(index) as HTMLElement | null;
                if (board && column) board.scrollTo({ left: column.offsetLeft - board.offsetLeft, behavior: 'smooth' });
              }}>{t('nav.today')}</button>
            )}
            <button
              className="iconbtn"
              aria-label={t('board.next')}
              title={t('board.next')}
              disabled={!reach.right}
              onClick={() => step(1)}
            >
              <Icon name="arrow-right" size="sm" />
            </button>
          </span>
        </div>
      )}
      <div
        className={`board fullwidth${props.group === 'day' ? ' days' : ''}`}
        ref={boardRef}
        style={page ? ({ '--colw': `${page.width}px` } as React.CSSProperties) : undefined}
      >
        {columns.map((column) => {
          const columnChildrenOf = column.childrenOf ?? props.childrenOf;
          /* The column's own header line: time, what is still unestimated and,
             where the column is a day, how full it is. */
          const load = summariseLoad(column.items, columnChildrenOf, column.capacityMinutes ?? null);
          const parts = [
            load.estimatedMinutes > 0 ? formatDuration(load.estimatedMinutes, locale) : null,
            /* What has no estimate is not counted here: a column says its time
               when it has one, and is silent about the rest. */
            load.estimatedMinutes > 0 && load.percentage !== null ? `${load.percentage} %` : null,
          ].filter((part): part is string => part !== null);
          // An empty column has nothing to measure; "0 %" under it is noise.
          if (column.items.length === 0) parts.length = 0;
          const body = (isOver: boolean) => (
            <>
            {sectionDragPreview?.id === column.id && from >= 0 && to >= 0 && <div className="board-section-placeholder" aria-hidden="true" style={{ transform: `translateX(${placeholderShift()}px)` }} />}
            <section className={`col${collapsed.includes(column.id) ? ' collapsed' : ''}${draggingId && !column.dropTarget && !props.boardColumns && props.group !== 'none' ? ' not-target' : ''}${column.accent ? ` accent-${column.accent}` : ''}${isOver ? ` dropping${props.sort !== 'manual' ? ' sorted-drop' : ''}` : ''}${sectionDragPreview?.id === column.id ? ' section-carrying' : sectionDragPreview && column.onRename ? ' section-shifting' : ''}`}
              style={sectionDragPreview?.id === column.id ? { transform: `translate(${sectionDragPreview.x}px, ${sectionDragPreview.y}px)` } : column.onRename && sectionDragPreview ? { transform: `translateX(${columnShift(column.id)}px)` } : undefined}>
            {column.onRename && <BoardSectionSlots id={column.id} />}
            {collapsed.includes(column.id) ? <button className="board-rail" data-collapse-id={column.id} aria-expanded="false" aria-label={t('nav.expandGroup', { name: column.title })} onClick={() => setColumnCollapsed(column.id, false)}>
              <Icon name="arrow-right" size="sm" /><strong>{column.title}</strong><small>{load.taskCount}</small>
            </button> : <>
            <BoardSectionHeader id={column.onRename ? column.id : undefined}>
              <button className="iconbtn sm board-collapse" data-collapse-id={column.id} aria-expanded="true" aria-label={t('nav.collapseGroup', { name: column.title })} onClick={() => setColumnCollapsed(column.id, true)}><Icon name="caret" size="sm" /></button>
              <div className="chead-title">
                {column.onRename ? (
                  <SectionName
                    id={column.id}
                    value={column.title}
                    placeholder={t('section.untitled')}
                    label={t('section.name')}
                    onRename={column.onRename}
                    wrap
                  />
                ) : (
                  <strong>{column.title}</strong>
                )}
                <small className={load.level === 'over' ? 'over' : undefined}>
                  {column.dropTarget?.kind === 'day' && <LoadRing percentage={load.percentage} />} {[t('metrics.tasks', { count: load.taskCount }), ...parts].join(' · ')}
                </small>
              </div>
              {column.action}
              {column.onDelete && column.dropTarget?.kind === 'section' && <BoardSectionMenu id={column.id} name={column.title} projectId={column.dropTarget.projectId} onDelete={column.onDelete} />}
            </BoardSectionHeader>
            {/* A column is a list its cards take a place in, like a list's
                group: the place follows the pointer between the cards (#20).
                Its heading and its "Add task" stay put; the cards between
                them are what scrolls (#300). */}
            <ColumnBody>
            <RowListContext.Provider value={column.dropTarget && props.sort === 'manual' ? {
              order: props.order ?? 'project',
              ids: column.items.filter((item) => !item.projection).map((item) => item.id),
              target: column.dropTarget,
              viewKey: props.viewKey,
              grouped: !props.boardColumns && isGroupProperty(column.dropTarget),
            } : null}>
            {column.items.map((item) => (
              <DraggableTask
                key={item.id}
                item={item}
                childrenOf={columnChildrenOf}
                onOpen={props.onOpen}
                showProject={props.showProject}
                showSection={column.accent === 'quick' || props.group === 'step'}
                surface="card"
              />
            ))}
            </RowListContext.Provider>
            {isOver && props.sort === 'manual' && <div className="dropbar" aria-hidden="true" />}
            {/* While a card hovers an empty column, its place stands where the text was. */}
            {column.items.length === 0 && (!isOver || props.sort !== 'manual') && <p className="empty">{t('group.empty')}</p>}
            </ColumnBody>
            {/* Not a card: a card is a task, and the thing that makes one is
                the end of the column rather than something sitting in it. */}
            {(column.onAddTask ?? props.addToGroup?.(column.id)) && (
              <button
                className="coladd"
                onClick={column.onAddTask ?? props.addToGroup?.(column.id)}
              >
                <Icon name="plus" size="sm" />
                {t('nav.addTaskHere')}
              </button>
            )}
            </>}
            </section>
            </>
          );

          return column.dropTarget ? (
            <Droppable target={column.dropTarget} scope={`board:${props.viewKey}:${column.id}`} key={column.id}>
              {({ isOver }) => body(isOver && (props.sort === 'manual' || movingIds.some((id) => !column.items.some((it) => it.id === id))))}
            </Droppable>
          ) : (
            <div key={column.id}>{body(false)}</div>
          );
        })}
        {props.onAddSection && (
          <AddSectionColumn
            onAdd={(name) => {
              const board = boardRef.current;
              if (board) {
                beforeAddScroll.current = board.scrollLeft;
                // The Add tile moves right, but it must not anchor the viewport with it.
                board.style.scrollSnapType = 'none';
                board.style.overflowAnchor = 'none';
              }
              return props.onAddSection!(name);
            }}
            onAdded={() => {
              /* Replace Add in the current viewport with the new section.
                 The Add tile moving right must never pull earlier columns away. */
              const board = boardRef.current;
              if (board) {
                window.requestAnimationFrame(() => {
                  board.scrollLeft = beforeAddScroll.current;
                  window.requestAnimationFrame(() => {
                    board.scrollLeft = beforeAddScroll.current;
                    const column = board.querySelector<HTMLElement>('.coladdsection')?.previousElementSibling;
                    if (column) {
                      const box = column.getBoundingClientRect();
                      const viewport = board.getBoundingClientRect();
                      const delta = box.right > viewport.right ? box.right - viewport.right
                        : box.left < viewport.left ? box.left - viewport.left : 0;
                      if (Math.abs(delta) > 1) board.scrollLeft += delta;
                    }
                    board.style.removeProperty('overflow-anchor');
                    board.style.removeProperty('scroll-snap-type');
                  });
                });
              }
            }}
          />
        )}
      </div>
      {selectionBox}
      {/* Where the swiping is: drawn on a phone only, where the board is one column wide. */}
      {slots > 1 && (
        <div className="boarddots" aria-hidden="true">
          {Array.from({ length: slots }, (_, index) => <i key={index} className={index === Math.min(at, slots - 1) ? 'on' : undefined} />)}
        </div>
      )}
    </div>
  );
}

/**
 * The board's own way to make a section (#108).
 *
 * A column after the last one, as in Todoist's board: at rest it is a quiet
 * dashed place saying what it does; clicked, it is a name field. Enter makes
 * the section — the same call the list's "Add section" line makes, so the
 * two are the same section — and Escape, or leaving the field empty, makes
 * nothing.
 */
function AddSectionColumn({
  onAdd, onAdded,
}: { onAdd: (name: string) => Promise<void> | void; onAdded: () => void }) {
  const { t } = useT();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const fieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (editing) fieldRef.current?.focus({ preventScroll: true }); }, [editing]);

  const cancel = () => { setEditing(false); setName(''); };
  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) { cancel(); return; }
    void onAdd(trimmed);
    setName('');
    setEditing(false);
    onAdded();
  };

  return (
    <div className="coladdsection">
      {editing ? (
        <form
          className="col addsection-form"
          onSubmit={(e) => { e.preventDefault(); submit(); }}
        >
          <input
            ref={fieldRef}
            className="addsection-field"
            value={name}
            placeholder={t('section.name')}
            aria-label={t('section.name')}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') { e.preventDefault(); cancel(); }
            }}
            onBlur={(e) => {
              // Leaving for one of the form's own buttons is not leaving.
              if (e.relatedTarget && e.currentTarget.form?.contains(e.relatedTarget as Node)) return;
              if (!name.trim()) cancel();
            }}
          />
          <div className="addsection-actions">
            <button type="button" className="btn quiet" onClick={cancel}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn primary" disabled={!name.trim()}>
              {t('section.add')}
            </button>
          </div>
        </form>
      ) : (
        <button className="addsection-col" onClick={() => setEditing(true)}>
          <Icon name="plus" size="sm" />
          {t('section.add')}
        </button>
      )}
    </div>
  );
}

function BoardSectionHeader({ id, children }: { id?: string; children: ReactNode }) {
  const { t } = useT();
  const drag = useDraggable({ id: `section:${id ?? ''}`, disabled: !id, data: { surface: 'board-section' } });
  return <div className="chead" ref={drag.setNodeRef} {...(id ? drag.attributes : {})}
    onKeyDown={(event) => { if (id) drag.listeners?.onKeyDown?.(event); }}
    onPointerDown={(event) => {
      if (!id || (event.target as HTMLElement).closest('button,input,textarea,.gnamewrap')) return;
      drag.listeners?.onPointerDown?.(event);
    }}
    aria-label={id ? t('section.move') : undefined}>{children}</div>;
}
function BoardSectionSlots({ id }: { id: string }) {
  const dragging = useStore((s) => s.draggingSectionId);
  const disabled = !dragging || dragging === id;
  const before = useDroppable({ id: `section-slot:${id}:before`, disabled });
  const after = useDroppable({ id: `section-slot:${id}:after`, disabled });
  return <><span ref={before.setNodeRef} className={`board-section-slot before${before.isOver ? ' over' : ''}`} /><span ref={after.setNodeRef} className={`board-section-slot after${after.isOver ? ' over' : ''}`} /></>;
}

function BoardSectionMenu({ id, name, projectId, onDelete }: { id: string; name: string; projectId: string; onDelete: () => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return <><button ref={anchor} className="iconbtn sm" aria-label={t('section.actions')} title={t('section.actions')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}><Icon name="more" size="sm" /></button>{open && <SectionMenu sectionId={id} name={name} projectId={projectId} anchor={anchor.current} onClose={() => setOpen(false)} onDelete={onDelete} onEdit={() => { const input = document.querySelector<HTMLElement>(`[data-section-name="${CSS.escape(id)}"]`); input?.focus(); input?.click(); }} />}</>;
}
