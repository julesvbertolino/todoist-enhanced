import { inlineSpans } from '@/domain/inlineMarks';
import { useDataSnapshot } from '@/hooks/useDataSnapshot';
import { TodoistMark } from '../TodoistMark';
import { takeCommentsRequest } from '../TaskCommentBadge';
import { menuLabel, showTaskActivity } from '@/features/projectLogEvent';
import { useDismissiblePopover } from '@/hooks/useDismissiblePopover';
import { Select } from '../Select';
import { TaskActions } from '../TaskActions';
import { usePhone } from '@/hooks/usePhone';
import { useProjectPeople } from '@/hooks/useProjectPeople';
import { AssigneeBadge } from '../AssigneeBadge';
import { AssigneeField } from '../AssigneeField';
import { useCreateTag } from '@/hooks/useCreateTag';
import { Fragment, Suspense, lazy, useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { copyText, isTemporaryId, todoistTaskUrl } from '@/api/links';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { Overlay } from './Overlay';
import { isTopOverlay } from './overlayStack';
import { Icon } from '../Icon';
import { hashForTask, openInNewWindow } from '@/lib/newWindow';
import { ProgressRing } from '../ProgressRing';
import { PomodoroButton } from '../PomodoroButton';
import { editSurfaceKeys } from '../editSurfaceKeys';
import { ChecklistProgress, DescriptionEditor, DescriptionView } from '../Checklist';
import { checklistPreview, toggleItemAt } from '@/domain/checklist';
import { useT } from '@/hooks/useT';
import { useMenuKeys } from '@/hooks/useMenuKeys';
import { useData } from '@/hooks/useData';
import { navigate } from '@/hooks/useRoute';
import { useStore } from '@/store/store';
import { completionTick } from '@/store/tick';
import { useConfirm } from './Confirm';
import {
  effectiveEstimate, formatDuration,
} from '@/domain/estimates';
import {
  deadlineDate, dueDate, formatRelativeDay, formatTime, hasTime, isOverdue, toApiDate, toApiDateTime,
} from '@/domain/dates';
import { nextOccurrence, nextOccurrenceLabel } from '@/domain/nextOccurrence';
import { plainTitle, renderInlineMarkdown, renderTitle } from '@/domain/markdown';
import { parseShorthand, savedRefusals, type TextRange } from '@/domain/shorthand';
import { dueForDate } from '@/domain/recurrence';
import { DurationField } from '../DurationField';
import { TaskNameField } from '../TaskNameField';
import { PlacementField } from '../PlacementField';
const TaskThread = lazy(() => import('@/features/TaskThread').then((module) => ({ default: module.TaskThread })));
const CommentThread = lazy(() => import('../CommentThread').then((module) => ({ default: module.CommentThread })));
import { ReminderPanel } from '../ReminderPanel';
import { DateField } from '../DateField';
import { markerStyle } from '@/domain/colors';
import { assignees } from '@/domain/sharing';
import { ESTIMATE_PREFIX, displayTaskContent, isUncompletable, toggleUncompletableContent, toDisplayPriority, toTodoistPriority, weekLabel, type Item, monthLabel } from '@/domain/types';
import { dropMutation, type DropTarget } from '@/domain/dnd';
import { taskShortcuts } from '../DatePicker';
import { matchesSearch } from '@/domain/search';
import { byLabelOrder } from '@/domain/orderKey';
import { intlDate } from '@/lib/intl';

interface TaskDetailProps {
  taskId: string | null;
  onClose: () => void;
  onOpen: (id: string) => void;
}

/** The id a subtask row registers under, in both of its roles. */
export const subtaskRowId = (id: string): string => `subtask:${id}`;

/**
 * A subtask row that can be picked up and dropped onto another.
 *
 * It registers in the app's one drag context rather than opening a second, the
 * way the sidebar's project rows do, and it is both the handle and the landing
 * place — dropping one on another puts it in that one's position.
 */
function SubtaskRow({ id, done, uncompletable, children }: { id: string; done: boolean; uncompletable: boolean; children: React.ReactNode }) {
  const rowId = subtaskRowId(id);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: rowId });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: rowId });
  const { t } = useT();

  return (
    <div
      ref={setDropRef}
      data-uncompletable={uncompletable ? '' : undefined}
      data-task-id={id}
      className={`subtaskrow${done ? ' done' : ''}${isDragging ? ' lifting' : ''}${isOver && !isDragging ? ' landing' : ''}`}
    >
      {/* Dragged by its handle, so the row's own controls keep working. */}
      <span className="drag subdrag" title={t('detail.reorderSubtask')} ref={setNodeRef} {...attributes} {...listeners}>
        <Icon name="drag" size="sm" />
      </span>
      {children}
    </div>
  );
}

function EditableSubtask({ child, onOpen }: { child: Item; onOpen: (id: string) => void }) {
  const { t, locale } = useT();
  const updateTask = useStore((s) => s.updateTask);
  const toggleTask = useStore((s) => s.toggleTask);
  const setRecurrence = useStore((s) => s.setRecurrence);
  const snapshot = useDataSnapshot();
  const naturalDates = useStore((s) => s.prefs.naturalDates);
  const dateFormat = useStore((s) => s.prefs.dateFormat);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(child.content);
  /* The words the title already had are not read again as an order (#117). */
  const [refusals, setRefusals] = useState<TextRange[]>([]);
  const editRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const hour12 = useStore((s) => s.prefs.hour12);
  const fields = useStore((s) => s.prefs.taskFields);
  const due = dueDate(child);
  const deadline = deadlineDate(child);
  /* A subtask committed to the week or the month with no day is shown by that, as a row does, not by the tag that carries it. */
  const horizon = child.due ? null : child.labels.some((l) => l.toLowerCase() === weekLabel().toLowerCase())
    ? 'nav.sideWeek' as const
    : child.labels.some((l) => l.toLowerCase() === monthLabel().toLowerCase()) ? 'nav.month' as const : null;
  const labels = child.labels.filter((label) => !label.toLowerCase().startsWith(ESTIMATE_PREFIX)
    && !(horizon && [weekLabel().toLowerCase(), monthLabel().toLowerCase()].includes(label.toLowerCase())));
  const preview = fields.description ? checklistPreview(child.description) : '';
  const { childrenOf } = useData();
  const { minutes, computed } = effectiveEstimate(child, childrenOf);
  /* The chips a task row draws, in the order the person chose in Display (a subtask lives in its parent's project, so the project is left out). */
  const detailOrder = useStore((s) => s.prefs.detailOrder);
  const labelColours = Object.values(snapshot.labels);
  const pieces: Partial<Record<string, ReactNode>> = {
    estimate: fields.estimate && minutes !== null && (
      <span className="est" title={computed ? t('task.computedEstimate') : undefined}>
        <Icon name="clock" />{formatDuration(minutes, locale)}{computed && '*'}
      </span>),
    date: fields.date && (due ? (
      <span className={isOverdue(child) ? 'late' : 'at'}>
        <Icon name="calendar" />
        {formatRelativeDay(due, locale)}{hasTime(child.due) && ` ${formatTime(due, locale, hour12)}`}
      </span>) : horizon && (
      <span className="at tone-later"><Icon name="calendar" />{t(horizon)}</span>)),
    deadline: fields.deadline && deadline && <span className="deadline"><Icon name="deadline" />{formatRelativeDay(deadline, locale)}</span>,
    labels: fields.labels && labels.map((label) => (
      <span className="tag" key={label} style={markerStyle(labelColours.find((l) => l.name === label)?.color)}>
        <Icon name="tag" size="sm" />{label}
      </span>)),
  };
  const chips = detailOrder.map((chip) => {
    const piece = pieces[chip];
    return Array.isArray(piece) ? (piece.length > 0 ? <Fragment key={chip}>{piece}</Fragment> : null) : piece ? <Fragment key={chip}>{piece}</Fragment> : null;
  });

  useEffect(() => {
    if (!editing) {
      setDraft(child.content);
      setRefusals(savedRefusals(child.content, snapshot, naturalDates, dateFormat, locale));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-read only when the title or the mode changes.
  }, [child.content, editing]);

  const stopEditing = () => {
    setEditing(false);
    requestAnimationFrame(() => editRef.current?.focus());
  };
  const save = () => {
    /* Read as a title is (#264): a date, a repeat, `p1`, `@tag` and an
       estimate apply to the subtask. A `#project` stays text, since a subtask
       cannot live outside its parent's project. */
    const first = parseShorthand(draft, snapshot, naturalDates, refusals, dateFormat, undefined, undefined, locale);
    const asText = first.ranges.filter((r) => r.kind === 'project').map(({ start, end }) => ({ start, end }));
    const read = asText.length > 0
      ? parseShorthand(draft, snapshot, naturalDates, [...refusals, ...asText], dateFormat, undefined, undefined, locale) : first;
    const content = read.content.trim();
    if (!content) { inputRef.current?.focus(); return; }
    const fields: Record<string, unknown> = {};
    const storedContent = content;
    if (storedContent !== child.content) fields.content = storedContent;
    if (read.date) fields.due = dueForDate(child.due, read.date);
    if (read.priority) fields.priority = toTodoistPriority(read.priority);
    if (read.labels.length > 0) fields.labels = [...new Set([...child.labels, ...read.labels])];
    if (read.minutes !== null) fields.estimateMinutes = read.minutes;
    if (Object.keys(fields).length > 0) void updateTask(child.id, fields);
    if (read.recurrence) void setRecurrence(child.id, read.recurrence);
    stopEditing();
  };
  return (
    /* The box and the title both read `child.checked`, through the row's
       `done` class, so one can never say done while the other says open (#164). */
    <SubtaskRow id={child.id} done={child.checked} uncompletable={isUncompletable(child)}>
      {!isUncompletable(child) && (
        <span
          className={`check p${toDisplayPriority(child.priority)}`}
          role="checkbox"
          aria-checked={child.checked}
          aria-label={t('task.complete')}
          tabIndex={0}
          onClick={() => { completionTick(child); void toggleTask(child.id); }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              completionTick(child);
              void toggleTask(child.id);
            }
          }}
        ><Icon name="check" /></span>
      )}
      {editing ? (
        <TaskNameField
          fieldRef={inputRef}
          fieldClassName="textfield subtaskedit"
          autoFocus
          value={draft}
          placeholder=""
          ariaLabel={t('detail.editSubtask')}
          onChange={setDraft}
          onSubmit={save}
          onCancel={stopEditing}
          snapshot={snapshot}
          naturalDates={naturalDates}
          refusals={refusals}
          onRefusals={setRefusals}
        />
      ) : (
        <span className="subtaskbody">
          <button className="subtasktitle" onClick={() => onOpen(child.id)}>
            <AssigneeBadge id={child.responsible_uid} />
            <span dangerouslySetInnerHTML={{ __html: renderTitle(displayTaskContent(child), { anchors: false }) }} />
          </button>
          {/* What the parent's list shows under a subtask, so it need not be opened to be read (#281). */}
          {preview && <span className="tdesc" dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(preview) }} />}
          {chips.some(Boolean) && <span className="meta">{chips}</span>}
        </span>
      )}
      <span className="subtaskactions">
        {editing ? (
          <button className="subtaskaction" onClick={save}>{t('common.save')}</button>
        ) : (
          <button ref={editRef} className="subtaskaction" aria-label={t('detail.editSubtask')} onClick={() => setEditing(true)}>
            <Icon name="edit" size="sm" />
          </button>
        )}
        <TaskActions item={child} childrenOf={childrenOf} onOpen={onOpen} fullMore />
      </span>
    </SubtaskRow>
  );
}

/**
 * The full task.
 *
 * Laid out as in the design: the checkbox and title share a line, the
 * description sits on the title's own left edge, and every property lives in
 * the right-hand column. Destructive actions are behind the overflow menu,
 * never next to Close.
 */
/**
 * Which property each letter opens, inside an opened task.
 *
 * Todoist's letters where Todoist has one for the same thing, and the first
 * letter of the property's own name where it does not. `t` is the date, as it
 * is on a row; `d` is the deadline, which is the other date and needs telling
 * apart from it.
 */
const PANEL_KEYS: Record<string, string> = {
  p: 'project',
  t: 'start',
  d: 'deadline',
  e: 'estimate',
  y: 'priority',
  l: 'tags',
};

/** The same table read the other way, for the letter a property shows. */
const KEY_FOR_PROP: Record<string, string> = Object.fromEntries(
  Object.entries(PANEL_KEYS).map(([key, prop]) => [prop, key.toUpperCase()]),
);

export function TaskDetail({ taskId, onClose, onOpen }: TaskDetailProps) {
  const phone = usePhone();
  const pendingWrites = useStore((s) => s.pendingCount);
  const { t, locale } = useT();
  const { snapshot, childrenOf } = useData();
  const assignTask = useStore((s) => s.assignTask);
  const updateTask = useStore((s) => s.updateTask);
  const toggleTask = useStore((s) => s.toggleTask);
  const removeTask = useStore((s) => s.removeTask);
  const createTask = useStore((s) => s.createTask);
  const duplicateTask = useStore((s) => s.duplicateTask);
  const moveTask = useStore((s) => s.moveTask);
  const setRecurrence = useStore((s) => s.setRecurrence);
  const skipOccurrence = useStore((s) => s.skipOccurrence);
  const naturalDates = useStore((s) => s.prefs.naturalDates);
  const dateFormat = useStore((s) => s.prefs.dateFormat);
  const toast = useStore((s) => s.toast);
  const demo = useStore((s) => s.demo);
  /* A window over the list, or a panel on the right (Settings → Open a task in). */
  const variant = useStore((s) => s.prefs.taskOpen) === 'panel' ? 'side' : 'sheet';
  const confirm = useConfirm();
  /* Named, so the panel's own keys can tell whether it is the dialog in front. */
  const overlayId = useId();

  const item = taskId ? snapshot.items[taskId] : null;
  const skipDate = item ? nextOccurrence(item) : null;
  useEffect(() => {
    if (!item || !takeCommentsRequest(item.id)) return;
    const frame = requestAnimationFrame(() => {
      const section = document.querySelector<HTMLElement>('.detail-body .comments');
      section?.scrollIntoView({ block: 'nearest' });
      section?.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [item]);
  useProjectPeople(item?.project_id);
  const loadTask = useStore((s) => s.loadTask);
  const logbookEntry = useStore((s) => s.logbookEntry);
  /* A task completed before the last sync is not in the snapshot: it is
     fetched from Todoist, and the panel says so meanwhile (#103). */
  const [missing, setMissing] = useState<'loading' | 'gone' | 'offline' | null>(null);
  const present = !!item;
  useEffect(() => {
    if (!taskId || present) { setMissing(null); return; }
    let live = true;
    setMissing('loading');
    void loadTask(taskId).then((result) => { if (live) setMissing(result === 'ready' ? null : result); });
    return () => { live = false; };
  }, [taskId, present, loadTask]);

  /* The list the panel walks with ▲ ▼ (#104): the rows of the page behind it,
     top to bottom, as they are drawn. Remembered, so a task ticked off or
     moved out of the list still knows where it was and ▼ goes on from there.
     A task opened from nowhere in the list (search, the Logbook) has none. */
  const walk = useRef<{ ids: string[]; at: number } | null>(null);
  const walked = useRef(false);
  const onPage = taskId
    ? [...new Set([...document.querySelectorAll<HTMLElement>('.screen.active [data-task-id]')]
      .map((row) => row.dataset.taskId ?? ''))].filter(Boolean)
    : [];
  const here = taskId ? onPage.indexOf(taskId) : -1;
  if (here >= 0) walk.current = { ids: onPage, at: here };
  else if (walk.current && walk.current.ids[walk.current.at] !== taskId) walk.current = null;
  const previousId = walk.current && walk.current.at > 0 ? walk.current.ids[walk.current.at - 1] : null;
  const nextId = walk.current && walk.current.at < walk.current.ids.length - 1
    ? walk.current.ids[walk.current.at + 1] : null;
  const step = (id: string | null) => {
    if (!id) return;
    walked.current = true;
    onOpen(id);
  };
  const stepRef = useRef({ previousId, nextId, step });
  stepRef.current = { previousId, nextId, step };

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [editingDescription, setEditingDescription] = useState(false);
  /* A title that holds links is read as the words it shows; clicking it opens the Markdown as written. */
  const [editingTitle, setEditingTitle] = useState(false);
  const [focusDescription, setFocusDescription] = useState(false);
  const [descriptionClick, setDescriptionClick] = useState<{ x: number; y: number } | null>(null);
  const [subtaskDraft, setSubtaskDraft] = useState('');
  /** Readings of the title turned down while editing it. */
  const [refusals, setRefusals] = useState<TextRange[]>([]);
  const [subtaskRefusals, setSubtaskRefusals] = useState<TextRange[]>([]);
  const [addingSubtask, setAddingSubtask] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const tagsButton = useRef<HTMLButtonElement>(null);
  const tagsPanel = useRef<HTMLDivElement | null>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const [tagQuery, setTagQuery] = useState('');
  const newTagChoice = useCreateTag(tagQuery);
  const createLabelOn = useStore((s) => s.createLabelOn);
  const panelRef = useRef<HTMLDivElement>(null);
  const menuRef = useMenuKeys(menuOpen, () => setMenuOpen(false));
  useDismissiblePopover(tagPickerOpen, tagsButton, tagsPanel, () => setTagPickerOpen(false), true);
  useDismissiblePopover(menuOpen, moreButton, menuRef, () => setMenuOpen(false), true);
  const titleRef = useRef<HTMLTextAreaElement | HTMLInputElement>(null);
  /** Asked for, then done. The one action in here that cannot be taken back. */
  const askThenDelete = useCallback(() => {
    if (!item) return;
    setMenuOpen(false);
    const { id, content } = item;
    void confirm({
      title: t('task.deleteTitle'),
      body: t('task.deleteConfirm', { name: content }),
      confirmLabel: t('task.delete'),
      destructive: true,
    }).then((ok) => {
      if (!ok) return;
      void removeTask(id);
      onClose();
    });
  }, [confirm, item, onClose, removeTask, t]);

  /**
   * The panel's own keys.
   *
   * A task opened is a page of its own, and until now the only thing the
   * keyboard could do to it was close it. Each property answers to the letter
   * it starts with — Todoist's letter where Todoist has one — and the key
   * opens the field rather than editing it, because the fields are pickers
   * that already know how to be driven from a keyboard once they are open.
   *
   * Only while the caret is not in a field. Every one of these letters is also
   * a letter, and the title and the description are both places somebody is
   * typing words that contain them.
   */
  useEffect(() => {
    if (!item) return;
    const onKey = (event: KeyboardEvent) => {
      /* A confirmation or a search opened over the panel is in front of it,
         and the keys are its own: ↓ and J used to walk to the next task behind
         the question, and "." opened the panel's menu (#125). */
      if (!isTopOverlay(overlayId)) return;
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA'
        || target?.isContentEditable) return;
      // A picker already open is driving the keyboard itself.
      if (document.querySelector('.datepanel, .listbox, .popover.rowmenu')) return;

      if ((event.metaKey || event.ctrlKey)
        && (event.key === 'Backspace' || event.key === 'Delete')) {
        event.preventDefault();
        askThenDelete();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === '.') {
        event.preventDefault();
        setMenuOpen((open) => !open);
        return;
      }

      /* The next and previous task, as Todoist's ▲ ▼ and its J / K. */
      const walkTo = event.key === 'ArrowDown' || event.key === 'j' ? stepRef.current.nextId
        : event.key === 'ArrowUp' || event.key === 'k' ? stepRef.current.previousId
          : undefined;
      if (walkTo !== undefined) {
        event.preventDefault();
        stepRef.current.step(walkTo);
        return;
      }

      const prop = PANEL_KEYS[event.key.toLowerCase()];
      if (!prop) return;
      const row = panelRef.current?.querySelector<HTMLElement>(`[data-prop="${prop}"]`);
      const control = row?.querySelector<HTMLElement>('button, input, textarea');
      if (!control) return;
      event.preventDefault();
      control.scrollIntoView({ block: 'nearest' });
      /* A button here is a picker's face, and opening it is the whole point of
         the key; a field is somewhere to type, and is simply given the caret. */
      if (control.tagName === 'BUTTON') control.click();
      else control.focus();
    };

    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [askThenDelete, item, overlayId]);

  // Re-seed the editable fields whenever a different task is opened.
  useEffect(() => {
    if (!item) return;
    setTitle(displayTaskContent(item));
    setDescription(item.description);
    setEditingDescription(false);
    setEditingTitle(false);
    setFocusDescription(false);
    setAddingSubtask(false);
    setSubtaskDraft('');
    /* The saved title is a name, not something being typed: nothing in it is
       read until it is edited (#117). */
    setRefusals(savedRefusals(displayTaskContent(item), snapshot, naturalDates, dateFormat, locale));
    setMenuOpen(false);
    setTagPickerOpen(false);
  }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- Re-seed only for a different task; sync updates must preserve edits.

  if (!item) {
    if (!taskId || !missing) return null;
    return (
      <Overlay open onClose={onClose} label={t('detail.title')} overlayId={overlayId} variant={variant}>
        <p className={`detail-missing${missing === 'loading' ? ' loading' : ''}`} role="status">
          {t(missing === 'loading' ? 'detail.loading' : missing === 'gone' ? 'detail.gone' : 'detail.offline')}
        </p>
      </Overlay>
    );
  }

  /* When it was completed: its own date once ticked, or the Logbook's for a
     recurring task, which rolled on and is shown as its next occurrence. A
     one-off task unticked from the Logbook is just active again — it has no
     "next occurrence" to explain, so the banner has nothing left to say. */
  const fromLogbook = logbookEntry && (logbookEntry.task_id ?? logbookEntry.id) === item.id
    ? logbookEntry : null;
  const completedOn = item.checked
    ? (item.completed_at ?? fromLogbook?.completed_at ?? null)
    : (item.due?.is_recurring ? fromLogbook?.completed_at ?? null : null);

  const formattedTitle = inlineSpans(item.content).length > 0;
  const priority = toDisplayPriority(item.priority);
  const due = dueDate(item);
  /* No day, but committed to the week or the month: the start date says so, in words. */

  const moveTo = (target: DropTarget) => {
    const mutation = dropMutation(item, target);
    if (mutation?.update) return updateTask(item.id, mutation.update);
  };
  const deadline = deadlineDate(item);
  const subtasks = childrenOf(item.id);
  const countableSubtasks = subtasks.filter((c) => !isUncompletable(c));
  const doneSubtasks = countableSubtasks.filter((c) => c.checked).length;
  const { minutes, computed } = effectiveEstimate(item, childrenOf);
  /* The parents above this task, outermost first. Guarded against a cycle the
     server should never send but which would otherwise hang the panel. */
  const ancestors: Item[] = [];
  for (
    let parent = item.parent_id ? snapshot.items[item.parent_id] : null;
    parent && ancestors.length < 10;
    parent = parent.parent_id ? snapshot.items[parent.parent_id] : null
  ) {
    ancestors.unshift(parent);
  }

  const project = snapshot.projects[item.project_id];
  const section = item.section_id ? snapshot.sections[item.section_id] : null;
  const visibleLabels = item.labels.filter((l) => !l.toLowerCase().startsWith('est-')).sort((a, b) => {
    const left = Object.values(snapshot.labels).find((l) => l.name === a);
    const right = Object.values(snapshot.labels).find((l) => l.name === b);
    return (left && right ? byLabelOrder(left, right) : 0) || a.localeCompare(b);
  });
  const allTags = Object.values(snapshot.labels)
    .filter((l) => !l.is_deleted && !l.name.startsWith('est-'))
    .sort(byLabelOrder);
  const filteredTags = allTags.filter((label) => matchesSearch(label.name, tagQuery));

  const { name: newTag, available: canCreateTag, busy: creatingTag } = newTagChoice;
  async function createAndAttachTag() {
    if (!item) return;
    if (!newTagChoice.available || newTagChoice.busy) return;
    const taskId = item.id;
    const query = newTagChoice.name;
    setTagQuery('');
    await createLabelOn(taskId, query);
  }

  const toggleTag = (name: string) => void updateTask(item.id, {
    labels: item.labels.includes(name)
      ? item.labels.filter((label) => label !== name)
      : [...item.labels, name],
  });

  /**
   * Saves the title, and everything the title turned out to be saying.
   *
   * Typing "call the plumber tomorrow p1 #Home" into a task's name should do
   * what typing it into the composer does. What the readers claim is taken out
   * of the name and written to the field it belongs to; what they do not claim
   * stays in the name exactly as it was typed.
   */
  /** Whether the title holds an edit that has not been saved yet. */
  const titleDirty = title !== displayTaskContent(item) && title !== item.content;

  /* Both ways out of an edit also let the field go: a title that has just been
     saved is not being edited any more, and a box still wearing its focus ring
     says it is. */
  const releaseTitle = () => { titleRef.current?.blur(); };

  const cancelTitle = () => {
    setTitle(displayTaskContent(item));
    setDescription(item.description);
    setEditingTitle(false);
    setEditingDescription(false);
    setFocusDescription(false);
    setRefusals(savedRefusals(displayTaskContent(item), snapshot, naturalDates, dateFormat, locale));
    releaseTitle();
  };

  const commitTitle = () => {
    const read = parseShorthand(title, snapshot, naturalDates, refusals, dateFormat, undefined, undefined, locale);
    const next = read.content.trim();
    if (!next) {
      // Nothing left to call it by: the edit is dropped rather than the name.
      setTitle(displayTaskContent(item));
      setRefusals(savedRefusals(displayTaskContent(item), snapshot, naturalDates, dateFormat, locale));
      return;
    }

    const fields: Record<string, unknown> = {};
    const storedContent = next;
    if (storedContent !== item.content) fields.content = storedContent;
    if (description !== item.description) fields.description = description;
    if (read.date) fields.due = dueForDate(item.due, read.date);
    if (read.priority) fields.priority = toTodoistPriority(read.priority);

    let labels = item.labels;
    if (read.labels.length > 0) labels = [...new Set([...labels, ...read.labels])];
    if (read.minutes !== null) fields.estimateMinutes = read.minutes;
    if (labels !== item.labels) fields.labels = labels;

    if (Object.keys(fields).length > 0) void updateTask(item.id, fields);

    /* A repeat is not an `item_update` field like the others: Todoist resolves
       the rule, so it is sent on its own and the date is left to it. */
    if (read.recurrence) void setRecurrence(item.id, read.recurrence);

    const movingProject = read.projectId && read.projectId !== item.project_id;
    const movingSection = read.sectionId && read.sectionId !== item.section_id;
    if (movingProject || movingSection) {
      void moveTask(
        item.id,
        read.sectionId ? { section_id: read.sectionId } : { project_id: read.projectId! },
      );
    }

    /*
     * What the title turned out to be saying, said back.
     *
     * The words are taken out of the name as they are saved, so a title typed
     * "… demain" and saved comes back one word shorter — which on its own is
     * indistinguishable from the edit having been thrown away. The line names
     * what was set instead, and the panel on the right shows it.
     */
    const applied = [
      read.date
        ? formatRelativeDay(new Date(`${read.date.slice(0, 10)}T00:00:00`), locale)
          + (read.date.includes('T') ? ` ${read.date.slice(11, 16)}` : '')
        : null,
      read.recurrence?.string ?? null,
      read.projectId ? snapshot.projects[read.projectId]?.name ?? null : null,
      read.priority ? `P${read.priority}` : null,
      ...read.labels.map((label) => `@${label}`),
      read.minutes !== null ? formatDuration(read.minutes, locale) : null,
    ].filter(Boolean);
    if (applied.length > 0) toast(applied.join(' · '));

    /* Saved, the title is a name again: what is left of it is not read a
       second time. */
    setRefusals(savedRefusals(next, snapshot, naturalDates, dateFormat, locale));
    setTitle(next);
    setEditingTitle(false);
    setEditingDescription(false);
    setFocusDescription(false);
    releaseTitle();
  };
  /* The box is ticked on the text as it is now, not as it was when the panel
     opened: two ticks in a row, or one after a sync, lose neither (#157). */
  const tickChecklist = (line: number) => {
    const latest = useStore.getState().snapshot.items[item.id]?.description ?? item.description;
    const next = toggleItemAt(latest, line);
    if (next !== latest) void updateTask(item.id, { description: next });
  };
  /* Opened on what the task says now: a box ticked since the panel opened is in it. */
  const startEditingDescription = (point: { x: number; y: number } | null = null) => {
    setDescriptionClick(point);
    setDescription(useStore.getState().snapshot.items[item.id]?.description ?? item.description);
    setEditingTitle(true);
    setFocusDescription(true);
    setEditingDescription(true);
  };

  function addSubtask() {
    const content = subtaskDraft.trim();
    if (!content) {
      setAddingSubtask(false);
      return;
    }
    /* Read the way the composer reads a title (#264): a date, a repeat, `p1`,
       `@tag` and `(25)` in the line apply to the subtask. A `#project` does
       not: a subtask lives in its parent's project, so that word stays text. */
    const first = parseShorthand(content, snapshot, naturalDates, subtaskRefusals, dateFormat, undefined, undefined, locale);
    const keepAsText = first.ranges.filter((r) => r.kind === 'project').map(({ start, end }) => ({ start, end }));
    const read = keepAsText.length > 0
      ? parseShorthand(content, snapshot, naturalDates, [...subtaskRefusals, ...keepAsText], dateFormat, undefined, undefined, locale)
      : first;
    const title = read.content.trim() || content;
    void createTask({
      content: title,
      project_id: item!.project_id,
      parent_id: item!.id,
      ...(read.priority ? { priority: toTodoistPriority(read.priority) } : {}),
      ...(read.labels.length > 0 ? { labels: read.labels } : {}),
      ...(read.minutes === null ? {} : { estimateMinutes: read.minutes }),
      ...(read.recurrence
        ? { due: { string: read.recurrence.string, lang: read.recurrence.lang, is_recurring: true } }
        : read.date
          ? { due: { date: read.date, timezone: null, string: read.date, lang: 'en', is_recurring: false } }
          : {}),
    });
    setSubtaskRefusals([]);
    setSubtaskDraft('');
  }

  /* The section belongs here with the project rather than being left to the
     breadcrumb: this is the panel a task is edited in, and where it lives was
     the one property it could read but not change. A move, not an update:
     `item_update` takes neither a project nor a section, so the field used to
     move the task on screen only. One row, in one place: first on a wide
     screen, last of the chips on a phone. */
  const propertyTip = (prop: string, en: string, fr: string) => ({
    'data-tip-label': locale === 'fr' ? fr : en,
    'data-tip-shortcut': KEY_FOR_PROP[prop],
    'data-tip-above': 'true',
  });
  const projectProp = (
          <div className="prop" data-prop="project" {...propertyTip('project', 'Change project', 'Changer de projet')}>
            <span className="proplabel">{t('detail.project')}</span>
            <PlacementField
              plainProject
              matchWidth
              ariaLabel={t('detail.project')}
              value={{ projectId: item.project_id, sectionId: item.section_id }}
              onChange={(place) => void moveTask(
                item.id,
                place.sectionId
                  ? { section_id: place.sectionId }
                  : { project_id: place.projectId },
              )}
            />
          </div>
  );

  return (
    <Overlay
      open
      onClose={onClose}
      label={t('detail.title')}
      overlayId={overlayId}
      variant={variant}
      returnFocusTo={() => (walked.current && taskId
        ? document.querySelector<HTMLElement>(`.screen.active [data-task-id="${taskId}"]`)
        : null)}
    >
      <header className="detail-top">
        {/*
          * Where the task is, as the way back rather than as a caption.
          *
          * A subtask opened from its parent used to be a dead end: the panel
          * said which project it was in and nothing about the task it belongs
          * to, and closing was the only way back up. Each ancestor is a link
          * now, the project included. The section is not one, because there is
          * no page that is a section.
          */}
        <nav className="crumb" aria-label={t('detail.whereItIs')}>
          {project && (
            <button
              className="crumblink"
              onClick={() => { onClose(); navigate('project', project.id); }}
            >
              <span className="hash" style={markerStyle(project.color)}>#</span>
              {project.name}
            </button>
          )}
          {section && (
            <>
              <span className="crumb-sep">/</span>
              <span className="crumbhere">{section.name}</span>
            </>
          )}
          {ancestors.map((parent) => (
            <span className="crumbstep" key={parent.id}>
              <span className="crumb-sep">/</span>
              <button className="crumblink" onClick={() => onOpen(parent.id)}>
                {plainTitle(parent.content)}
              </button>
            </span>
          ))}
          {/* The task's own name ends the trail. On a phone it is dropped:
              the headline two lines below says it already, and said twice in
              a column 375px wide it is the whole top of the panel spent on
              one sentence. */}
          <span className="crumbstep crumbself">
            <span className="crumb-sep">/</span>
            <span className="crumbhere" aria-current="page">{plainTitle(editingTitle ? title : displayTaskContent(item))}</span>
          </span>
        </nav>

        <div className="detail-tools">
          <PomodoroButton taskId={item.id} />
          {walk.current && (
            <span className="detail-walk">
              <button
                className="iconbtn"
                aria-label={t('detail.previousTask')}
                title={`${t('detail.previousTask')} (K)`}
                disabled={!previousId}
                onClick={() => step(previousId)}
              >
                <Icon name="caret-up" />
              </button>
              <button
                className="iconbtn"
                aria-label={t('detail.nextTask')}
                title={`${t('detail.nextTask')} (J)`}
                disabled={!nextId}
                onClick={() => step(nextId)}
              >
                <Icon name="caret" />
              </button>
            </span>
          )}
          <div className="menuwrap">
            <button
              className="iconbtn"
              aria-label={t('task.moreActions')}
              title={t('task.moreActions')}
              ref={moreButton}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <Icon name="more" />
            </button>
            {menuOpen && (
              <div className="popover rowmenu" role="menu" ref={menuRef}>
                <button
                  className="opt"
                  onClick={() => {
                    setMenuOpen(false);
                    window.open(todoistTaskUrl(item.id), '_blank', 'noopener');
                  }}
                >
                  <span><TodoistMark className="ic ic-sm menu-mark" /> {t('task.openInTodoist')}</span>
                </button>
                {!isTemporaryId(item.id) && (
                  <button className="opt" onClick={() => { setMenuOpen(false); if (!openInNewWindow(hashForTask(item.id))) toast(t('window.blocked')); }}>
                    <span><Icon name="external" size="sm" /> {t('window.open')}</span>
                  </button>
                )}
                {!demo && !isTemporaryId(item.id) && (
                  <button
                    className="opt"
                    onClick={() => {
                      setMenuOpen(false);
                      void copyText(todoistTaskUrl(item.id))
                        .then((ok) => toast(t(ok ? 'task.linkCopied' : 'task.linkNotCopied')));
                    }}
                  >
                    <span><Icon name="link" size="sm" /> {t('task.copyLink')}</span>
                  </button>
                )}
                {(demo || !isTemporaryId(item.id)) && (
                  <button className="opt" onClick={() => { setMenuOpen(false); showTaskActivity(item.id); }}>
                    <span><Icon name="clock" size="sm" /> {menuLabel(locale).title}</span>
                  </button>
                )}
                <button
                  className="opt"
                  onClick={() => {
                    setMenuOpen(false);
                    void duplicateTask(item.id).then(() => toast(t('task.duplicated')));
                  }}
                >
                  <span><Icon name="copy" size="sm" /> {t('task.duplicate')}</span>
                </button>
                <button className="opt" onClick={() => {
                  setMenuOpen(false);
                  void updateTask(item.id, { content: toggleUncompletableContent(item) });
                }}><span><Icon name="lock" size="sm" /> {t(isUncompletable(item) ? 'task.makeCompletable' : 'task.makeUncompletable')}</span></button>
                <hr />
                <button className="opt danger" onClick={askThenDelete}>
                  <span><Icon name="close" size="sm" /> {t('task.delete')}</span>
                </button>
              </div>
            )}
          </div>

          <button className="iconbtn" aria-label={t('detail.close')} title={t('detail.close')} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
      </header>

      <div className="detail-body" ref={panelRef}>
        <div className="detail-main">
          {completedOn && (
            <p className="detail-done">
              <Icon name="check" size="sm" />
              {t(item.checked ? 'detail.completedOn' : 'detail.completedNext', {
                date: intlDate(locale, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })
                  .format(new Date(completedOn)),
              })}
            </p>
          )}
          {/* Said next to the title, not only in the breadcrumb, where it was easy
              to miss that the task is a subtask at all (#339). */}
          {ancestors.length > 0 && (
            <p className="subtaskof">
              <Icon name="subtask" size="sm" />
              {t('detail.subtaskOf')}
              <button className="crumblink" onClick={() => onOpen(ancestors[ancestors.length - 1].id)}>
                {plainTitle(ancestors[ancestors.length - 1].content)}
              </button>
            </p>
          )}
          <div className={`detail-headline${item.checked ? ' done' : ''}`} data-uncompletable={isUncompletable(item) ? '' : undefined}>
            {!isUncompletable(item) && (
              <span
                className={`check p${priority}`}
                role="checkbox"
                aria-checked={item.checked}
                aria-label={t('task.complete')}
                tabIndex={0}
                onClick={() => { completionTick(item); void toggleTask(item.id); }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    completionTick(item);
                    void toggleTask(item.id);
                  }
                }}
              >
                <Icon name="check" />
              </span>
            )}

            <div className="detail-content">
              <div className={editingTitle ? "detail-edit-surface is-editing" : "detail-edit-surface"} onKeyDownCapture={(event) => { if (editingTitle) editSurfaceKeys(event, titleRef.current); }}>
              {/* A title with a link in it reads as it does in the list, "Title (video)",
                  and the Markdown is only shown once it is clicked to be edited. */}
              {formattedTitle && !editingTitle && !titleDirty ? (
                <div
                  className="titleview"
                  role="button"
                  tabIndex={0}
                  aria-label={t('detail.title')}
                  onClick={(e) => {
                    if ((e.target as Element).closest('a[href]')) return;
                    setTitle(item.content);
                    setRefusals(savedRefusals(item.content, snapshot, naturalDates, dateFormat, locale));
                    setEditingTitle(true);
                    setEditingDescription(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setTitle(item.content);
                    setRefusals(savedRefusals(item.content, snapshot, naturalDates, dateFormat, locale));
                    setEditingTitle(true);
                    setEditingDescription(true);
                    }
                  }}
                  dangerouslySetInnerHTML={{ __html: renderTitle(displayTaskContent(item)) }}
                />
              ) : (
                /* The same field the composer uses, so a title edited here
                   reads what a title typed there reads: a date, a repeat, a
                   project, a tag, a priority — marked as you type and taken out
                   of the name when it is saved. */
                <TaskNameField
                  value={title}
                  richInitially={formattedTitle && editingTitle}
                  onChange={setTitle}
                  onSubmit={commitTitle}
                  onCancel={cancelTitle}
                  onFocus={() => {
                    setEditingTitle(true);
                    setEditingDescription(true);
                    if (isUncompletable(item) && title === displayTaskContent(item)) {
                      setTitle(item.content);
                      setRefusals(savedRefusals(item.content, snapshot, naturalDates, dateFormat, locale));
                    }
                  }}
                  onBlur={() => {}}
                  autoFocus={editingTitle && !focusDescription}
                  placeholder={t('detail.title')}
                  ariaLabel={t('detail.title')}
                  snapshot={snapshot}
                  naturalDates={naturalDates}
                  refusals={refusals}
                  onRefusals={setRefusals}
                  multiline
                  fieldClassName="titlefield"
                  fieldRef={titleRef}
                />
              )}

              {/* Where the checklist's progress is read: with the description it
                  belongs to, whether it is being edited or read (#157). */}
              <ChecklistProgress description={editingDescription ? description : item.description} />

              {editingDescription ? (
                /* Escape leaves the field, and leaving the field saves — the
                   same thing clicking away from it does. Nothing typed here is
                   ever discarded, so Escape and clicking away agree. ⌘↵ is the
                   same act, said deliberately. The checklist's lines are rows
                   to edit, not Markdown to type (#157). */
                <DescriptionEditor
                  value={description}
                  onChange={setDescription}
                  onCommit={commitTitle}
                  onCancel={cancelTitle}
                  commitOnBlur={false}
                  placeholder={t('detail.descriptionPlaceholder')}
                  ariaLabel={t('detail.description')}
                  autoFocus={focusDescription}
                  focusPoint={descriptionClick}
                />
              ) : (
                /* Not a <button>: the description holds links, and a link
                   inside a button is followed by some browsers and swallowed
                   by others (#101). A click on a link follows it; anywhere
                   else, or Enter, edits. */
                <div
                  role="button"
                  tabIndex={0}
                  className={`descview${item.description ? '' : ' placeholder'}`}
                  onClick={(e) => {
                    // A link is followed and a box is ticked; neither opens the editor.
                    if ((e.target as Element).closest('a[href], .checkitem input')) return;
                    e.preventDefault();
                    startEditingDescription({ x: e.clientX, y: e.clientY });
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      startEditingDescription();
                    }
                  }}
                  aria-label={t('detail.description')}
                >
                  {item.description ? (
                    <DescriptionView value={item.description} onToggle={tickChecklist} />
                  ) : (
                    <><Icon name="list" size="sm" /> {t('detail.description')}</>
                  )}
                </div>
              )}
              </div>
              {editingTitle && (
                <div className="titleactions">
                  {/* The action runs on `click`, which is what a mouse press and
                      Enter or Space on a focused button both send (#145). It
                      used to run on `mousedown`, which the keyboard never
                      sends, so the buttons did nothing for anyone tabbing to
                      them. The mouse-down is only kept to stop the field
                      losing its caret before the click lands. */}
                  <button
                    className="btn sm"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={cancelTitle}
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    className="btn sm primary"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={commitTitle}
                  >
                    {t('common.save')}
                  </button>
                </div>
              )}

            </div>
          </div>

          {/* No subtask yet: a plain link, under the description. The grey block appears when one is being added (#599). */}
          {subtasks.length === 0 && !addingSubtask ? (
            <section className="detail-section boxed subtasks-empty">
              <button className="addline" onClick={() => setAddingSubtask(true)}>
                <Icon name="plus" size="sm" />
                {t('detail.addSubtask')}
              </button>
            </section>
          ) : (
          <section className={`detail-section boxed${subtasks.length === 0 ? ' opening' : ''}`}>
            <h3 className="sectionlabel">
              {t('detail.subtasks')}
              {countableSubtasks.length > 0 && (
                <span className="count subprog">
                  <ProgressRing done={doneSubtasks} total={countableSubtasks.length} size="sm" />
                  {t('task.subtaskProgress', { done: doneSubtasks, total: countableSubtasks.length })}
                </span>
              )}
            </h3>

            {subtasks.map((child) => <EditableSubtask child={child} onOpen={onOpen} key={child.id} />)}

            {addingSubtask ? (
              <TaskNameField
                autoFocus
                fieldClassName="textfield subtaskfield"
                placeholder={t('detail.addSubtask')}
                ariaLabel={t('detail.addSubtask')}
                value={subtaskDraft}
                onChange={setSubtaskDraft}
                onBlur={() => { addSubtask(); setAddingSubtask(false); }}
                onSubmit={addSubtask}
                onCancel={() => {
                  setSubtaskDraft('');
                  setAddingSubtask(false);
                }}
                snapshot={snapshot}
                naturalDates={naturalDates}
                refusals={subtaskRefusals}
                onRefusals={setSubtaskRefusals}
              />
            ) : (
              <button className="addline" onClick={() => setAddingSubtask(true)}>
                <Icon name="plus" size="sm" />
                {t('detail.addSubtask')}
              </button>
            )}
          </section>
          )}


          {(demo || !isTemporaryId(item.id))
            ? <Suspense fallback={null}><TaskThread itemId={item.id} projectId={item.project_id} /></Suspense>
            : <Suspense fallback={null}><CommentThread itemId={item.id} /></Suspense>}
        </div>

        <aside className="detail-side">
          {!phone && projectProp}
          <div className={!due && !item.due?.is_recurring ? 'prop empty-date' : 'prop'} data-prop="start" {...(due ? propertyTip('start', 'Change start date', 'Modifier la date de début') : propertyTip('start', 'Add a start date', 'Ajouter une date de début'))}>
            <span className="proplabel">{t('detail.startDate')}</span>
            <DateField
              compactEmpty
              withTime
              reminderTaskId={item.id}
              value={due ? (hasTime(item.due) ? toApiDateTime(due) : toApiDate(due)) : ''}
              label={t('detail.startDate')}
              placeholder={t('date.pick')}
              shortcuts={taskShortcuts(t, locale, {
                day: (date) => void moveTo({ kind: 'day', date }),
                today: () => void moveTo({ kind: 'today' }),
                anytime: () => void moveTo({ kind: 'anytime' }),
                month: () => void moveTo({ kind: 'month' }),
                someday: () => void moveTo({ kind: 'someday' }),
              })}
              onChange={(value, how) => {
                /* Keeps the rule. Writing the date into `due.string` is what
                   ends a series, and picking a day in a calendar is never a
                   request to stop something repeating — the field below is. */
                void updateTask(item.id, {
                  due: value ? dueForDate(item.due, value, 'en', { dropTime: how?.clearTime }) : null,
                });
              }}
              /* The rule has its own field below; the picker's Repeat builds
                 one without typing it (#202). The field keeps showing the day. */
              recurrence={item.due?.is_recurring ? item.due : null}
              onRecurrence={(rule) => void setRecurrence(item.id, rule)}
              duration={{
                minutes: computed ? null : minutes,
                onChange: (value) => void updateTask(item.id, { estimateMinutes: value }),
              }}
              /* Skipping one occurrence belongs to the date, in its picker, as
                 in the row's schedule menu (#352). */
              skip={item.due?.is_recurring ? {
                label: t('task.nextOccurrence'),
                title: t('task.nextOccurrenceHint'),
                hint: skipDate ? nextOccurrenceLabel(skipDate, locale) : undefined,
                onSkip: () => void skipOccurrence(item.id),
              } : undefined}
              onClearRecurrence={() => {
                if (!item.due?.is_recurring) return;
                void updateTask(item.id, { due: { ...item.due, string: item.due.date, is_recurring: false } });
              }}
            />
          </div>

          {/* On a phone the properties other than the date are one row of chips, as in
              the composer; on a wide screen this wrapper draws nothing and they are the
              rows they always were, project first (#294). */}
          <div className="propchips">
          <div className={!deadline ? 'prop empty-date' : 'prop'} data-prop="deadline" {...(deadline ? propertyTip('deadline', 'Change deadline', 'Modifier l’échéance') : propertyTip('deadline', 'Add a deadline', 'Ajouter une échéance'))}>
            <span className="proplabel">{t('detail.deadline')}</span>
            <DateField
              compactEmpty
              icon="deadline"
              premiumDeadline
              upgradeSource="task-detail-deadline"
              value={deadline ? toApiDate(deadline) : ''}
              label={t('detail.deadline')}
              /* The property's name is not drawn on a phone, where it is a chip:
                 an empty chip has to say which date it is. */
              placeholder={phone ? t('detail.deadline') : t('date.pick')}
              onChange={(value) =>
                void updateTask(item.id, { deadline: value ? { date: value, lang: locale } : null })}
            />
          </div>

          <div className={minutes === null ? 'prop empty-date' : 'prop'} data-prop="estimate" {...(minutes !== null ? propertyTip('estimate', 'Change duration', 'Modifier la durée') : propertyTip('estimate', 'Add a duration', 'Ajouter une durée'))}>
            <span className="proplabel">{t('detail.estimate')}</span>
            {/* The same face as the date, the deadline and the project beside it; the chooser is the
                one the row's menu opens, with the usual durations and a field for the others. */}
            <DurationField compactEmpty={!computed} compact
              minutes={computed ? null : minutes}
              pendingWrites={pendingWrites}
              placeholder={
                computed && minutes !== null
                  ? `${formatDuration(minutes, locale)} · ${t('task.computedEstimate')}`
                  : t('task.estimateChoose')
              }
              onCommit={async (value) => {
                await updateTask(item.id, { estimateMinutes: value });
                const state = useStore.getState();
                const saved = state.snapshot.items[item.id];
                if (!saved || effectiveEstimate(saved, () => []).minutes !== value) return 'failed';
                return state.pendingCount > 0 ? 'pending' : 'accepted';
              }}
            />
          </div>

          <div className="prop" data-prop="priority" {...propertyTip('priority', 'Change priority', 'Modifier la priorité')}>
            <span className="proplabel">{t('detail.priority')}</span>
            {/* One chip on a phone, as in the composer: four pills would be most of the row. */}
            {phone ? (
              <Select
                variant="chip"
                label={t('detail.priority')}
                ariaLabel={t('detail.priority')}
                chipIcon={<Icon name="flag" size="sm" style={{ color: `var(--p${priority})` }} />}
                tint={`var(--p${priority})`}
                value={String(priority)}
                onChange={(next) => void updateTask(item.id, { priority: toTodoistPriority(Number(next) as 1 | 2 | 3 | 4) })}
                options={([1, 2, 3, 4] as const).map((p) => ({ value: String(p), label: `P${p}` }))}
              />
            ) : (
            <div className="priopills" data-priority={priority} role="radiogroup" aria-label={t('detail.priority')}>
              {([1, 2, 3, 4] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={priority === p}
                  tabIndex={priority === p ? 0 : -1}
                  className={`priopill p${p}`}
                  onKeyDown={(event) => {
                    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
                    event.preventDefault();
                    const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
                    const next = ((p - 1 + direction + 4) % 4 + 1) as 1 | 2 | 3 | 4;
                    void updateTask(item.id, { priority: toTodoistPriority(next) });
                    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`.priopill.p${next}`)?.focus();
                  }}
                  onClick={() => void updateTask(item.id, { priority: toTodoistPriority(p) })}
                >
                  <Icon name="flag" size="sm" />
                  {`P${p}`}
                </button>
              ))}
            </div>
            )}
          </div>

          {/* Only where somebody else is in the project: elsewhere there is
              nobody to give it to. */}
          {(assignees(snapshot, item.project_id).length > 0 || item.responsible_uid) && (
            <div className="prop" data-prop="assignee">
              <span className="proplabel">{t('detail.assignee')}</span>
              <AssigneeField projectId={item.project_id} value={item.responsible_uid}
                onChange={(next) => void assignTask(item.id, next)} />
            </div>
          )}

          <div className="prop" data-prop="tags" {...propertyTip('tags', 'Add tags', 'Ajouter des étiquettes')}>
            <span className="prophead">
              <span className="proplabel">{t('detail.labels')}</span>
              <button
                ref={tagsButton}
                className="propadd"
                aria-label={t('composer.labels')}
                title={t('composer.labels')}
                aria-expanded={tagPickerOpen}
                onClick={() => setTagPickerOpen((openNow) => {
                  if (!openNow) setTagQuery('');
                  return !openNow;
                })}
              >
                <Icon name="plus" size="sm" />
              </button>
            </span>

            <div className="pills">
              {visibleLabels.map((label) => {
                const known = Object.values(snapshot.labels).find((l) => l.name === label);
                return (
                  /* A real chip (#408): the tag's colour and glyph, its name cut
                     cleanly when long, and its own button to take it off this
                     task. The tag itself is never deleted from here. */
                  <span key={label} className="pill tagpill" style={markerStyle(known?.color)}>
                    <span className="tagname" title={label}>{label}</span>
                    <button
                      type="button"
                      className="tagremove"
                      aria-label={t('composer.removeTag', { name: label })}
                      title={t('composer.removeTag', { name: label })}
                      onClick={() => void updateTask(item.id, { labels: item.labels.filter((l) => l !== label) })}
                    >
                      <Icon name="close" size="sm" />
                    </button>
                  </span>
                );
              })}
            </div>

            {tagPickerOpen && (
              <div
                className="popover tagpicker"
                role="dialog"
                aria-label={t('composer.labels')}
                /* The tags property sits at the foot of a scrolling panel, so
                   the list it opens can land below the fold. Bring it up. */
                ref={(node) => { tagsPanel.current = node; node?.scrollIntoView({ block: 'nearest' }); }}
              >
                <div className="pickersearch">
                  <Icon name="search" size="sm" />
                  <input
                    autoFocus
                    value={tagQuery}
                    placeholder={t('nav.search')}
                    aria-label={t('nav.search')}
                    onChange={(event) => setTagQuery(event.target.value)}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                      if (event.key === 'Enter' && canCreateTag) {
                        event.preventDefault();
                        void createAndAttachTag();
                      } else if (event.key === 'Enter' && filteredTags[0]) {
                        event.preventDefault();
                        toggleTag(filteredTags[0].name);
                      }
                      if (event.key === 'Escape') setTagPickerOpen(false);
                    }}
                  />
                </div>
                {canCreateTag && <button className="opt" disabled={creatingTag} onClick={() => void createAndAttachTag()}><Icon name="plus" size="sm" />{t('estimates.createTag', { name: newTag })}</button>}
                {allTags.length === 0 && <p className="menuhint">{t('labels.none')}</p>}
                {allTags.length > 0 && filteredTags.length === 0 && <p className="menuhint">{t('search.noResults')}</p>}
                {filteredTags.map((label) => (
                  <label className="checkrow" key={label.id}>
                    <input
                      type="checkbox"
                      checked={item.labels.includes(label.name)}
                      onChange={() => toggleTag(label.name)}
                    />
                    <Icon name="tag" size="sm" className="taglabel" style={markerStyle(label.color, false)} />
                    <span>{label.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {phone && projectProp}
          </div>
          <div className="prop task-reminders" data-prop="reminders">
            <ReminderPanel key={item.id} sidebar taskId={item.id} value={item.due?.date ?? ''}
              onSetDate={() => panelRef.current?.querySelector<HTMLButtonElement>('[data-prop="start"] button')?.click()} />
          </div>
        </aside>
      </div>
    </Overlay>
  );
}
