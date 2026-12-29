import { repeatDescription } from '@/domain/repeatDescription';
import { differenceInCalendarDays } from 'date-fns';
import { TaskCommentBadge } from './TaskCommentBadge';
import { tableRowColor } from '@/domain/table';
import { TableContext } from './TableContext';
import { TableCells } from './TableCells';
import { useDraggable } from '@dnd-kit/core';
import { Fragment, createContext, useContext, memo, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';
import { ProgressRing } from './ProgressRing';
import { ProjectIcon } from './ProjectIcon';
import { projectIconOf } from '@/domain/projectIcons';
import { checklistPreview } from '@/domain/checklist';
import { useRowTarget } from './dnd/useRowTarget';
import {
  GROUP_ATTR, RowListContext, SUBTASK_DRAG_PREFIX, TASK_DROP_EVENT, TASK_PLACE_EVENT, groupAnswers, useRowList,
  type TaskDropRequest, type TaskPlaceRequest,
} from './dnd/RowList';
import { ROW_MOVE_EVENT, type RowMove } from '@/hooks/useKeyboard';
import { TaskActions } from './TaskActions';
import { useRowArmed } from '@/hooks/useRowArmed';
import { DustActions, DustAge } from './DustRow';
import { useT } from '@/hooks/useT';
import { usePhoneBehaviour } from '@/hooks/useTouchLayout';
import { useRowGesture } from '@/hooks/useRowGesture';
import { useStore } from '@/store/store';
import { completionTick } from '@/store/tick';
import { displayTaskContent, isUncompletable, toDisplayPriority, weekLabel, type Item, monthLabel, type SortKey } from '@/domain/types';
import { sortItems } from '@/store/selectors';
import { effectiveEstimate, formatDuration } from '@/domain/estimates';
import { dateTone, deadlineDate, dueDate, formatRelativeDay, formatTime, hasTime, isOverdue, isToday, overdueBy } from '@/domain/dates';
import { markerStyle } from '@/domain/colors';
import { renderInlineMarkdown, renderTitle } from '@/domain/markdown';
import type { DetailChip } from '@/domain/taskDetails';

/**
 * Whether rows draw the subtasks nested under them.
 *
 * "Show subtasks" is a per-view filter, and a row three components deep has no
 * way of knowing which view it is in. A context carries the answer down instead
 * of a boolean being handed through every list, group and board column on the
 * way — the rows never had to know, and now they still do not.
 */
/**
 * How long a finished task stays on screen before it goes.
 *
 * Long enough to see the tick land and read it as "yes, that one", short
 * enough that nobody waits for it. Instant removal makes a mis-click
 * indistinguishable from a correct one: the row is simply gone and you are
 * left wondering which one you hit.
 */
/**
 * How long a ticked row stays before it goes.
 *
 * Exported so the review ticks a task off with the same pause: two places that
 * complete a task should not have two different ideas of how long that takes.
 */
export const COMPLETION_LINGER_MS = 420;

/** How long a fold waits for another click before it is sent to Todoist. */
const FOLD_SETTLE_MS = 400;

const ShowSubtasks = createContext(true);

export const SubtasksProvider = ShowSubtasks.Provider;

/** The page's Display sort, which open subtasks follow too unless it is manual (#700). */
const SubtaskSort = createContext<SortKey>('manual');
export const SubtaskSortProvider = SubtaskSort.Provider;

/** A subtask listed on its own, away from its parent, says whose it is (#448). */
/** The Matrix folds every task's subtasks until asked, on this page only: Todoist's own fold flag is left alone (#448). */
const LocalFold = createContext(false);
export const LocalFoldProvider = LocalFold.Provider;
const ParentChip = createContext(false);

export const ParentChipProvider = ParentChip.Provider;
/** The cards the Matrix put in an urgent quadrant because of their deadline (#329). */
const DeadlineUrgent = createContext<ReadonlySet<string> | null>(null);
export const DeadlineUrgentProvider = DeadlineUrgent.Provider;

interface TaskRowProps {
  item: Item;
  childrenOf: (id: string) => Item[];
  onOpen: (id: string) => void;
  /** Subtasks render indented under their parent. */
  depth?: number;
  showProject?: boolean;
  /** Names the section the task sits in, for a group that gathers from several (#154). */
  showSection?: boolean;
  /** A task that has been gathering dust: its age, and what to do about it (#161). */
  dust?: boolean;
  dragHandleProps?: Record<string, unknown>;
  /** Whether another task can be dropped onto this row to become its subtask. */
  nestable?: boolean;
  /** Registers the row itself as the thing being dragged, for a subtask. */
  dragRef?: (node: HTMLElement | null) => void;
  /** The row is the one in flight. */
  lifted?: boolean;
}

function TaskRowView({
  item, childrenOf, onOpen, depth = 0, showProject = true, showSection = false, dust = false, dragHandleProps,
  nestable = false, dragRef, lifted = false,
}: TaskRowProps) {
  const table = useContext(TableContext);
  const { setRowRef, nestOver, landing, landingBefore } = useRowTarget(item.id, { nestable, disabled: !!item.projection });
  const list = useRowList();
  const rowEl = useRef<HTMLDivElement | null>(null);
  /* Shown under the pointer only, so drawn the first time it comes (#365). */
  const handleArmed = useRowArmed(rowEl, lifted);

  /* ⌘↑ / ⌘↓ from the keyboard: this task takes the place of the one above or
     below it — among the list's tasks, or among its parent's subtasks — the
     same place a drop onto that neighbour would give it. At the edge of its
     group it goes on into the next group down (or up) that takes a drop, first
     in it going down and last going up, doing what a drop there does: another
     section, Quick, Anytime this week. A group that takes no drop (Behind
     schedule, the timed tasks) is passed over, as a drag passes over it, and
     where there is nothing left the task stays. A subtask stays with its
     parent, and a board's columns are side by side, not one after another. */
  useEffect(() => {
    const node = rowEl.current;
    if (!node) return;
    const onMove = (event: Event) => {
      if (!list) return;
      const move = (event as CustomEvent<RowMove>).detail;
      /* A nested subtask's list is its siblings, in the order they are drawn. */
      const siblings = item.parent_id && depth === 0
        ? childrenOf(item.parent_id).filter((task) => !task.checked).map((task) => task.id)
        : list.ids;
      if (move === 'top' || move === 'bottom') {
        // To an end of its own group: the first or the last place in it.
        const end = move === 'top' ? siblings[0] : siblings[siblings.length - 1];
        if (!end || end === item.id) return;
        const request: TaskPlaceRequest = {
          itemId: item.id, ontoId: end, list, subtask: Boolean(item.parent_id),
        };
        window.dispatchEvent(new CustomEvent(TASK_PLACE_EVENT, { detail: request }));
        return;
      }
      const step = move;
      const onto = siblings[siblings.indexOf(item.id) + step];
      if (onto) {
        const request: TaskPlaceRequest = {
          itemId: item.id, ontoId: onto, list, subtask: Boolean(item.parent_id),
        };
        window.dispatchEvent(new CustomEvent(TASK_PLACE_EVENT, { detail: request }));
        return;
      }

      if (item.parent_id || node.closest('.board')) return;
      const own = node.closest(`[${GROUP_ATTR}]`);
      if (!own) return;
      const groups = [...(node.closest('.screen') ?? document).querySelectorAll(`[${GROUP_ATTR}]`)];
      for (let at = groups.indexOf(own) + step; at >= 0 && at < groups.length; at += step) {
        const answer = groupAnswers.get(groups[at]);
        const target = answer?.list?.target ?? answer?.target;
        if (!answer || !target) continue;
        const ids = answer.list?.ids ?? [];
        if (answer.list && ids.length > 0) {
          const request: TaskPlaceRequest = {
            itemId: item.id,
            ontoId: step > 0 ? ids[0] : ids[ids.length - 1],
            list: answer.list,
            subtask: false,
            after: step < 0,
          };
          window.dispatchEvent(new CustomEvent(TASK_PLACE_EVENT, { detail: request }));
        } else {
          const request: TaskDropRequest = { itemId: item.id, target };
          window.dispatchEvent(new CustomEvent(TASK_DROP_EVENT, { detail: request }));
        }
        return;
      }
    };
    node.addEventListener(ROW_MOVE_EVENT, onMove);
    return () => node.removeEventListener(ROW_MOVE_EVENT, onMove);
  }, [item.id, item.parent_id, depth, list, childrenOf]);
  const { t, locale } = useT();
  /* Narrow reads: a row follows its own project, parent, section and the tag
     colours, so a change elsewhere in the account leaves it alone (#364). */
  const hasReminder = useStore((s) => Object.values(s.snapshot.reminders).some((r) => r.item_id === item.id && !r.is_deleted && r.type !== 'location'));
  const project = useStore((s) => s.snapshot.projects[item.project_id]);
  const parent = useStore((s) => (item.parent_id ? s.snapshot.items[item.parent_id] : undefined));
  const section = useStore((s) => ((showSection || showProject) && item.section_id ? s.snapshot.sections[item.section_id] : undefined));
  const labels = useStore((s) => s.snapshot.labels);
  const hour12 = useStore((s) => s.prefs.hour12);
  const toggleTask = useStore((s) => s.toggleTask);
  const keepInSomeday = useStore((s) => s.keepInSomeday);
  const picked = useStore((s) => s.selection.includes(item.id));
  const toggleSelection = useStore((s) => s.toggleSelection);
  const setSelectionAnchor = useStore((s) => s.setSelectionAnchor);
  const selectRange = useStore((s) => s.selectRange);
  const showSubtasks = useContext(ShowSubtasks) && !item.projection;
  const showParentChip = useContext(ParentChip) && depth === 0;
  const deadlineDrivesUrgency = Boolean(useContext(DeadlineUrgent)?.has(item.id));
  const fields = useStore((s) => s.prefs.taskFields);
  const detailOrder = useStore((s) => s.prefs.detailOrder);

  const phone = usePhoneBehaviour();
  /* The two gestures a phone has in place of a pointer hovering over the row:
     pull it aside for its buttons, hold it down for their names. */
  const gesture = useRowGesture(phone && !item.projection);

  /* Whether the subtasks are folded is Todoist's own flag on the task, so it
     survives a reload and reads the same in the official app (#238). A synced
     task carries `is_collapsed`; one read through the REST API, `collapsed`. */
  const updateTask = useStore((s) => s.updateTask);
  const storedFold = Boolean(item.is_collapsed ?? item.collapsed);
  /* A click folds at once, and only the last of a quick run of clicks is sent:
     each answer from Todoist carries the task as that one command left it, so
     answers to earlier clicks used to land after a later one and fold the
     row back and forth. */
  const [wantedFold, setWantedFold] = useState<boolean | null>(null);
  const foldTimer = useRef<{ timer: ReturnType<typeof setTimeout>; send: () => void } | null>(null);
  const storedFoldRef = useRef(storedFold);
  storedFoldRef.current = storedFold;
  const localFold = useContext(LocalFold);
  const [localFolded, setLocalFolded] = useState(true);
  const expanded = localFold ? !localFolded : !(wantedFold ?? storedFold);
  const toggleFold = () => {
    if (localFold) { setLocalFolded((folded) => !folded); return; }
    const next = expanded;
    setWantedFold(next);
    if (foldTimer.current) clearTimeout(foldTimer.current.timer);
    const send = () => {
      foldTimer.current = null;
      const sent = next !== storedFoldRef.current ? updateTask(item.id, { is_collapsed: next }) : Promise.resolve();
      void sent.finally(() => setWantedFold((wanted) => (wanted === next ? null : wanted)));
    };
    foldTimer.current = { timer: setTimeout(send, FOLD_SETTLE_MS), send };
  };
  /* A row that goes away mid-run (another page) still sends the last choice. */
  useEffect(() => () => {
    if (foldTimer.current) { clearTimeout(foldTimer.current.timer); foldTimer.current.send(); }
  }, []);
  /** Ticked here, not yet ticked at Todoist: the pause between the two. */
  const [settling, setSettling] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  /* Re-opening a task needs no pause — nothing disappears — so only the
     completing direction waits. A second click while it is waiting is ignored
     rather than queueing a second toggle that would undo the first. */
  const complete = () => {
    if (item.projection) return;
    if (item.checked) { void toggleTask(item.id); return; }
    if (settling) return;
    completionTick(item);
    setSettling(true);
    /* A row that is still there afterwards — a habit that stays in today's
       list, a repeating task in a project — is not "settling" any more, or it
       would stay faded and out of reach of the pointer for good. */
    timer.current = setTimeout(() => { void toggleTask(item.id).finally(() => setSettling(false)); }, COMPLETION_LINGER_MS);
  };

  const uncompletable = isUncompletable(item);
  const children = childrenOf(item.id);
  const subtaskSort = useContext(SubtaskSort);
  const openChildren = useMemo(() => {
    const open = children.filter((c) => !c.checked);
    if (subtaskSort === 'manual' || open.length < 2) return open;
    return sortItems(open, subtaskSort, childrenOf, 'project', useStore.getState().snapshot);
  }, [children, subtaskSort, childrenOf]);
  const countableChildren = children.filter((c) => !isUncompletable(c));
  const doneChildren = countableChildren.filter((c) => c.checked).length;

  const { minutes, computed } = effectiveEstimate(item, childrenOf);
  const priority = toDisplayPriority(item.priority);
  const due = dueDate(item);
  const deadline = deadlineDate(item);
  const late = isOverdue(item);
  const projectVisible = showProject && !(depth > 0 && parent?.project_id === item.project_id);
  /* A table's columns may sit on either side of the title: those before it come ahead of the checkbox. */
  const titleAt = table ? Math.max(0, table.columns.indexOf('title')) : 0;
  const columnsBefore = table ? table.columns.slice(0, titleAt) : [];
  const columnsAfter = table ? table.columns.slice(titleAt + 1) : [];
  const projectIcon = project ? projectIconOf(project) : null;
  const preview = useMemo(() => checklistPreview(item.description), [item.description]);

  /**
   * The DOM is the final truth about range order.
   *
   * Views may filter, sort, group and collapse their rows after the snapshot
   * has been read. Reading the rows that are actually mounted guarantees a
   * Shift range cannot pick a hidden group, another page, or a collapsed
   * subtask. The same function serves pointer and keyboard selection.
   */
  const pickRange = (additive: boolean) => {
    const visible = [...document.querySelectorAll<HTMLElement>('.screen.active [data-task-id]')]
      .map((row) => row.dataset.taskId)
      .filter((id): id is string => Boolean(id));
    const ids = [...new Set(visible)];
    /* Read when the range is made: a subscription redrew every row of the
       page each time a click moved the anchor (#367). */
    const { selectionAnchor } = useStore.getState();
    const from = selectionAnchor ? ids.indexOf(selectionAnchor) : -1;
    const to = ids.indexOf(item.id);
    if (from < 0 || to < 0) {
      selectRange([item.id], additive);
      return;
    }
    const start = Math.min(from, to);
    const end = Math.max(from, to);
    const range = ids.slice(start, end + 1);
    /* The clicked endpoint, not the bottom of an upward range, becomes the
       next anchor. `selectRange` uses the final id, so reverse when needed. */
    selectRange(to < from ? [...range].reverse() : range, additive);
  };

  // Estimate labels are shown as a duration, never as an ordinary tag.
  /* A task committed to the week or the month with no day is shown by that, as a
     date would be, not by the tag that carries it. */
  const horizon = item.due ? null : item.labels.some((l) => l.toLowerCase() === weekLabel().toLowerCase())
    ? 'nav.sideWeek' as const
    : item.labels.some((l) => l.toLowerCase() === monthLabel().toLowerCase()) ? 'nav.month' as const : null;
  const visibleLabels = item.labels.filter((l) => !l.toLowerCase().startsWith('est-')
    && !(horizon && [weekLabel().toLowerCase(), monthLabel().toLowerCase()].includes(l.toLowerCase())));

  /* A tag carries a colour in Todoist, so it carries it here too. The task
     stores names, and the colour lives on the label, which is the lookup. */
  const labelColours = useMemo(() => {
    const byName = new Map<string, string>();
    for (const label of Object.values(labels)) byName.set(label.name, label.color);
    return byName;
  }, [labels]);

  const lateDays = late ? overdueBy(item) : 0;
  const lateness = lateDays >= 2 ? lateLabel(lateDays, t) : null;
  const deadlineLate = deadline ? Math.max(0, differenceInCalendarDays(new Date(), deadline)) : 0;

  /* Each chip under the title, keyed so the row can draw them in any order. */
  const chips: Record<DetailChip, React.ReactNode> = {
    comments: <TaskCommentBadge key="comments" id={item.id} onOpen={onOpen} />,
    /* On a phone the pill leaves the title line, where it would push the title
       onto a second line, and stands first here (#155). */
    date: (
      <Fragment key="date">
        {due && (
          <span className={late ? 'late' : `at tone-${dateTone(item) ?? 'later'}`}>
            {!late && <Icon name="calendar" />}
            {/* Two days late or more, the chip says how late rather than when
                (#347): the exact date stays in the tooltip and the task panel. */}
            {lateness ? <span title={formatRelativeDay(due, locale)}>{lateness}</span> : <>
              {formatRelativeDay(due, locale)}
              {hasTime(item.due) && ` ${formatTime(due, locale, hour12)}`}
            </>}
          </span>
        )}
        {horizon && (
          <span className="at tone-later">
            <Icon name="calendar" />
            {t(horizon)}
          </span>
        )}
        {item.due?.is_recurring && (
          <span
            className={`repeatdot ${late ? 'late' : isToday(item) ? 'today' : 'future'}`}
            title={repeatDescription(item.due.string, locale)}
          >
            <Icon name="repeat" size="sm" />
          </span>
        )}
      </Fragment>
    ),
    estimate: minutes !== null && (
      <span className="est" key="estimate" title={computed ? t('task.computedEstimate') : undefined}>
        <Icon name="clock" />
        {formatDuration(minutes, locale)}
        {computed && '*'}
      </span>
    ),
    deadline: deadline && (
      <span
        className={`deadline${deadlineDrivesUrgency ? ' drives-urgency' : ''}`}
        key="deadline"
        title={deadlineDrivesUrgency ? t('matrix.urgentByDeadline') : undefined}
      >
        <Icon name="deadline" />
        {/* Past, a deadline reads like a late date: "Yesterday", then "3d late" (#451). */}
        {deadlineLate >= 2
          ? <span title={formatRelativeDay(deadline, locale)}>{lateLabel(deadlineLate, t)}</span>
          : formatRelativeDay(deadline, locale)}
      </span>
    ),
    project: projectVisible && project && (
      <span className="proj" key="project" style={markerStyle(project.color)} title={section ? `${project.name} / ${section.name}` : project.name}>
        {project.inbox_project
          ? <Icon name="inbox" size="sm" />
          : projectIcon ? <ProjectIcon iconId={projectIcon} size="sm" /> : <span className="projmark">#</span>}
        <span className="project-section-name">{project.name}{section ? ` / ${section.name}` : ''}</span>
      </span>
    ),
    labels: (
      <Fragment key="labels">
        {visibleLabels.map((label) => (
          <span className="tag" key={label} style={markerStyle(labelColours.get(label))}>
            <Icon name="tag" size="sm" />
            {label}
          </span>
        ))}
      </Fragment>
    ),
  };

  const subtaskPill = children.length > 0 ? (
    showSubtasks && openChildren.length > 0 ? (
      /* The progress pill is also how the subtasks fold: the thing that tells
         you there are some is the thing you press to put them away. */
      <button
        key="subtasks"
        className="subprog foldable"
        aria-expanded={expanded}
        aria-label={t(expanded ? 'task.foldSubtasks' : 'task.unfoldSubtasks')}
        title={t(expanded ? 'task.foldSubtasks' : 'task.unfoldSubtasks')}
        onClick={(e) => {
          e.stopPropagation();
          toggleFold();
        }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {countableChildren.length > 0 && <>
          <ProgressRing done={doneChildren} total={countableChildren.length} />
          {t('task.subtaskProgress', { done: doneChildren, total: countableChildren.length })}
        </>}
        <Icon name="caret" size="sm" className="subprog-chev" />
      </button>
    ) : countableChildren.length > 0 ? (
      <span className="subprog" key="subtasks">
        {countableChildren.length > 0 && <>
          <ProgressRing done={doneChildren} total={countableChildren.length} />
          {t('task.subtaskProgress', { done: doneChildren, total: countableChildren.length })}
        </>}
      </span>
    ) : null
  ) : null;

  return (
    <>
      <div
        ref={(node) => { rowEl.current = node; setRowRef(node); dragRef?.(node); }}
        className={`task${item.checked || settling ? ' done' : ''}${settling ? ' settling' : ''}${picked ? ' picked' : ''}${nestOver ? ' nesttarget' : ''}${landing ? ` landing${landingBefore ? ' landing-before' : ''}` : ''}${lifted ? ' dragging' : ''}${gesture.className}`}
        role="button"
        tabIndex={item.projection ? 0 : -1}
        /* The row the keyboard is on is the row that has focus, so the walk
           needs nothing but a way to recognise a task row in the document. */
        data-task-id={item.projection ? undefined : item.id}
        data-projection-id={item.projection ? item.id : undefined}
        /* Shift+K keeps it, and only a row in that group answers. */
        data-dust={dust ? '' : undefined}
        {...gesture.handlers}
        /* The tour lights up a parent together with the children under it,
           because the two being one thing is the point being made. They are
           siblings rather than nested — a wrapper here would have to fight the
           group's own layout — so the row says "take my following siblings
           too" and the tour works out the rectangle around the lot. */
        data-tour={showSubtasks && expanded && openChildren.length > 0 ? 'subtasks' : undefined}
        data-tour-extend={
          showSubtasks && expanded && openChildren.length > 0 ? 'siblings' : undefined
        }
        data-uncompletable={uncompletable ? '' : undefined}
        data-table-colored={table && tableRowColor(item, table.coloration, project?.color) ? '' : undefined}
        data-depth={depth > 0 ? depth : undefined}
        style={{
          ...(table ? { '--table-row-color': tableRowColor(item, table.coloration, project?.color) } as React.CSSProperties : {}),
          ...(depth > 0 ? ({ '--depth': depth } as React.CSSProperties) : {}),
          ...gesture.style,
        }}
        aria-selected={picked || undefined}
        onMouseDown={(e) => {
          if (e.shiftKey || e.metaKey || e.ctrlKey) e.preventDefault();
        }}
        /* Cmd (or Ctrl) and a click picks the row out instead of opening it:
           the same gesture every file list has used for thirty years, and the
           only one that does not cost the plain click its meaning. */
        onClick={(e) => {
          /* A link in the title or the description is followed, in a new
             tab; it does not also open the task (#101). */
          if ((e.target as Element).closest('a[href]')) return;
          if (item.projection) { onOpen(item.projection.sourceId); return; }
          if (e.shiftKey) {
            e.preventDefault();
            e.currentTarget.focus({ preventScroll: true });
            pickRange(e.metaKey || e.ctrlKey);
            return;
          }
          if (e.metaKey || e.ctrlKey) {
            e.preventDefault();
            e.currentTarget.focus({ preventScroll: true });
            toggleSelection(item.id);
            return;
          }
          /* A row that has just been pulled aside, or held down, has already
             answered the press. The click the browser sends afterwards is not
             a second instruction to open the task. */
          if (gesture.justGestured()) return;
          setSelectionAnchor(item.id);
          onOpen(item.id);
        }}
        onKeyDown={(e) => {
          /* Enter on a control inside the row — a menu's "Pick a date", one
             of its options — is that control's own press, not a request to
             open the task. */
          if (e.target !== e.currentTarget) return;
          if (item.projection && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault(); onOpen(item.projection.sourceId); return;
          }
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (e.shiftKey) { pickRange(e.metaKey || e.ctrlKey); return; }
            if (e.metaKey || e.ctrlKey) { toggleSelection(item.id); return; }
            setSelectionAnchor(item.id);
            onOpen(item.id);
          }
        }}
      >
        {dragHandleProps && (
          <span className="drag" title={t('task.drag')} {...dragHandleProps}>
            {handleArmed && <Icon name="drag" />}
          </span>
        )}

        {table && columnsBefore.length > 0 && <TableCells item={item} hideProject={!projectVisible} columns={columnsBefore} childrenOf={childrenOf} />}

        {uncompletable ? null : item.projection ? (
          <span className={`check forecast-check p${fields.priority ? priority : 4}`} role="checkbox" aria-checked="false" aria-disabled="true" aria-label={t('upcoming.projected')} onClick={(e) => e.stopPropagation()} />
        ) : (
          <span
            className={`check p${fields.priority ? priority : 4}`}
            role="checkbox"
            aria-checked={item.checked || settling}
            aria-label={t('task.complete')}
            tabIndex={item.projection ? 0 : -1}
            onClick={(e) => {
              e.stopPropagation();
              complete();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                complete();
              }
            }}
          >
            <Icon name="check" />
          </span>
        )}

        <span className="tmain">
          {/* Formatted as Todoist formats a title: a link is a link. */}
          <span className="trow-title">
            <span
              className="ttitle"
              dangerouslySetInnerHTML={{ __html: renderTitle(displayTaskContent(item)) }}
            />
          </span>

          {!table && preview && fields.description && (
            /* The row shows the formatted line, not the Markdown syntax, and
               never a checklist line: its boxes are in the task, only the items still
               to do follow the text (#157, #393). */
            <span
              className="tdesc"
              dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(preview) }}
            />
          )}

          {(table || showParentChip) && parent && (
            /* Todoist marks a subtask in its table; here the mark also says whose it is, and opens it. */
            <button type="button" className="parentchip" title={t('detail.subtaskOf') + ' ' + parent.content}
              onClick={(e) => { e.stopPropagation(); onOpen(parent.id); }}
              onKeyDown={(e) => e.stopPropagation()}>
              <Icon name="subtask" size="sm" />
              <span className="parentchip-name">{displayTaskContent(parent)}</span>
            </button>
          )}
          {table && subtaskPill}
          {table && <span className="meta"><TaskCommentBadge id={item.id} onOpen={onOpen} /></span>}
          {!table && <span className="meta">
            {hasReminder && <span title={t('detail.reminders')} aria-label={t('detail.reminders')}><Icon name="bell" size="sm" /></span>}
            {/* The chips in the user's order (Display → Show on each task). The
                sub-task pill is not one of them: it follows the deadline. */}
            {detailOrder.flatMap((chip) => [
              fields[chip] ? chips[chip] : null,
              chip === 'deadline' ? subtaskPill : null,
            ])}

            {dust && <DustAge item={item} />}

            {/* The page already is the project, so the section is enough; the full path is a hover away (#486). */}
            {section && !showProject && (
              <span className="sect" title={project ? `${project.name} / ${section.name}` : undefined}>
                <Icon name="section" size="sm" />
                {section.name}
              </span>
            )}

            {dust && <DustActions item={item} />}
          </span>}
        </span>

        {table && <TableCells item={item} hideProject={!projectVisible} columns={columnsAfter} childrenOf={childrenOf} />}
        {!item.projection && <span className="trow-end">
          <TaskActions
            item={item}
            childrenOf={childrenOf}
            onOpen={onOpen}
            onKeep={dust ? () => keepInSomeday(item.id) : undefined}
          />
        </span>}
      </div>

      {showSubtasks && expanded && !item.projection && <RowListContext.Provider value={{ order: 'project', ids: openChildren.map((child) => child.id), viewKey: list?.viewKey }}>
        {openChildren.map((child) => (
          <SubtaskRow
            key={child.id}
            item={child}
            childrenOf={childrenOf}
            onOpen={onOpen}
            depth={depth + 1}
            showProject={showProject}
            nestable={nestable}
          />
        ))}</RowListContext.Provider>}
    </>
  );
}

/** True when the task and everything under it, as `before` and `after` list it, is the same set of tasks. */
function sameTree(id: string, before: (id: string) => Item[], after: (id: string) => Item[]): boolean {
  const a = before(id);
  const b = after(id);
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((child, at) => child === b[at] && sameTree(child.id, before, after));
}

/**
 * A row redraws when its own task, the tasks under it, its siblings or what it
 * was handed change, not when the page around it does (#364). The function that
 * lists children is new with every change to the account, so it is compared by
 * what it answers for this row rather than by identity.
 */
export function sameRow(before: TaskRowProps, after: TaskRowProps): boolean {
  for (const key of Object.keys(after) as (keyof TaskRowProps)[]) {
    if (key !== 'childrenOf' && before[key] !== after[key]) return false;
  }
  if (Object.keys(before).length !== Object.keys(after).length) return false;
  if (before.childrenOf === after.childrenOf) return true;
  const parent = after.item.parent_id;
  const siblings = (parent ? before.childrenOf(parent) : []);
  const siblingsNow = (parent ? after.childrenOf(parent) : []);
  return sameTree(after.item.id, before.childrenOf, after.childrenOf)
    && siblings.length === siblingsNow.length
    && siblings.every((sibling, at) => sibling === siblingsNow[at]);
}

export const TaskRow = memo(TaskRowView, sameRow);

export { SUBTASK_DRAG_PREFIX };

/**
 * A subtask that can be picked up by its handle.
 *
 * Dragged out to the left, or onto a group, it becomes a task of its own;
 * dragged out to the right over another row, it moves under that one. The id
 * is prefixed because a task can be drawn twice, as a row of its own and under
 * its parent, and the drag registry keeps one entry per id. No wrapper goes
 * around the row: a board card styles its subtasks as the rows that follow
 * its first one, and a wrapper would turn each of them into a card of its own.
 */
function SubtaskRow(props: TaskRowProps) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: `${SUBTASK_DRAG_PREFIX}${props.item.id}`,
  });
  /* Stable, as in DraggableTask: new handlers on every render would redraw the subtask each time (#364). */
  const handleProps = useMemo(() => ({ ...attributes, ...listeners }), [attributes, listeners]);
  return (
    <TaskRow
      {...props}
      dragHandleProps={handleProps}
      dragRef={setNodeRef}
      lifted={isDragging}
    />
  );
}

/** "2d late", in days only: one unit reads at a glance which task is later (#347). */
function lateLabel(days: number, t: ReturnType<typeof useT>['t']): string {
  return t('task.lateDays', { count: days });
}
