import { useContext, useMemo } from 'react';
import { TableContext } from './TableContext';
import { Icon } from './Icon';
import { DateField } from './DateField';
import { taskShortcuts } from './DatePicker';
import { DurationField } from './DurationField';
import { MultiSelect } from './MultiSelect';
import { Select } from './Select';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { effectiveEstimate, formatDuration } from '@/domain/estimates';
import { dateTone, isOverdue } from '@/domain/dates';
import { monthLabel, toDisplayPriority, toTodoistPriority, weekLabel, type Item, type TableColumn, type DisplayPriority } from '@/domain/types';
import { tableColumnLabel } from '@/domain/table';
import { byLabelOrder } from '@/domain/orderKey';
import { markerStyle } from '@/domain/colors';
import { ProjectIcon } from './ProjectIcon';
import { AssigneeField } from './AssigneeField';
import { PersonAvatar } from './PersonAvatar';
import { assignees } from '@/domain/sharing';
import { projectIconOf } from '@/domain/projectIcons';
import { ROW_PICK_PROJECT_EVENT } from '@/hooks/useKeyboard';
import { dropMutation, type DropTarget } from '@/domain/dnd';

/** Inline values use the same controls and store commands as task details. */
export function TableCells({ item, columns, childrenOf, hideProject = false }: { hideProject?: boolean; item: Item; columns: TableColumn[]; childrenOf: (id: string) => Item[] }) {
  const { t, locale } = useT();
  const allLabels = useStore((s) => s.snapshot.labels);
  const allProjects = useStore((s) => s.snapshot.projects);
  const allSections = useStore((s) => s.snapshot.sections);
  const alone = useStore((s) => Boolean(s.snapshot.projects[item.project_id]?.inbox_project) || (!item.responsible_uid && assignees(s.snapshot, item.project_id).length === 0));
  const updateTask = useStore((s) => s.updateTask);
  const assignTask = useStore((s) => s.assignTask);
  const setEstimates = useStore((s) => s.setEstimates);
  const setTaskLabels = useStore((s) => s.setTaskLabels);
  const setRecurrence = useStore((s) => s.setRecurrence);
  const { minutes, computed } = effectiveEstimate(item, childrenOf);
  const freeze = useContext(TableContext)?.freeze;
  /* The tag picker lists the tags in the order of Todoist's own tag list (#430). */
  const orderedTags = useMemo(() => Object.values(allLabels)
    .filter((label) => !label.is_deleted && !label.name.startsWith('est-')).sort(byLabelOrder), [allLabels]);
  return <>{columns.filter((column) => column !== 'title').map((column) => {
    let content;
    if (column === 'date' || column === 'deadline') {
      const due = column === 'date';
      /* The start date offers the same places as everywhere else: this week, this month, someday. */
      const moveTo = (target: DropTarget) => {
        const mutation = dropMutation(item, target);
        if (mutation?.update) void updateTask(item.id, mutation.update);
      };
      const hasTag = (name: string) => item.labels.some((l) => l.toLowerCase() === name.toLowerCase());
      const horizon = !due || item.due ? null : hasTag(weekLabel()) ? t('nav.sideWeek') : hasTag(monthLabel()) ? t('nav.month') : null;
      content = <DateField reminderTaskId={due ? item.id : undefined} premiumDeadline={!due} upgradeSource="table-deadline" placeholder={horizon ?? undefined} shortcuts={due ? taskShortcuts(t, locale, {
        day: (date) => moveTo({ kind: 'day', date }),
        today: () => moveTo({ kind: 'today' }),
        anytime: () => moveTo({ kind: 'anytime' }),
        month: () => moveTo({ kind: 'month' }),
        someday: () => moveTo({ kind: 'someday' }),
      }) : undefined} value={(due ? item.due?.date : item.deadline?.date) ?? ''}
        label={t(tableColumnLabel[column])} withTime={due}
        recurrence={due && item.due?.is_recurring ? { string: item.due.string, lang: item.due.lang } : null}
        onRecurrence={due ? (rule) => void setRecurrence(item.id, rule) : undefined}
        onClearRecurrence={due ? () => void updateTask(item.id, { due: item.due ? { ...item.due, is_recurring: false, string: item.due.date } : null }) : undefined}
        onChange={(date) => void updateTask(item.id, due ? {
          due: date ? { date, timezone: item.due?.timezone ?? null, string: item.due?.is_recurring ? item.due.string : date,
            lang: item.due?.lang ?? 'en', is_recurring: item.due?.is_recurring ?? false } : null,
        } : { deadline: date ? { date, lang: 'en' } : null })} />;
    } else if (column === 'priority') content = <Select ariaLabel={t('detail.priority')} value={String(toDisplayPriority(item.priority))}
      options={[1, 2, 3, 4].map((priority) => ({ value: String(priority), label: `P${priority}`,
        visual: <span className={`table-priority-mark p${priority}`}><Icon name="flag" size="sm" /></span> }))}
      onChange={(value) => void updateTask(item.id, { priority: toTodoistPriority(Number(value) as DisplayPriority) })} />;
    else if (column === 'estimate') content = computed ? <span>{formatDuration(minutes ?? 0, locale)} *</span>
      : <DurationField compact minutes={minutes} placeholder={t('table.noDuration')}
        onCommit={async (value) => { await setEstimates([{ id: item.id, minutes: value }]); }} />;
    else if (column === 'labels') content = <MultiSelect compact label={t('detail.labels')} allLabel={t('filter.anyTag')} value={item.labels.filter((label) => !label.startsWith('est-'))}
      face={item.labels.some((label) => !label.startsWith('est-'))
        ? <span className="cell-tags">{(() => {
          const names = item.labels.filter((label) => !label.startsWith('est-'));
          return <>{names.slice(0, 2).map((label) => <span className="tag" key={label}
            style={markerStyle(Object.values(allLabels).find((entry) => entry.name === label)?.color)}><Icon name="tag" size="sm" />{label}</span>)}
          {/* In a narrow column the second tag gives way to a count that includes it (see .table-labels). */}
          {names.length > 2 && <span className="tag-more tag-more-wide">+{names.length - 2}</span>}
          {names.length > 1 && <span className="tag-more tag-more-narrow">+{names.length - 1}</span>}</>;
        })()}</span>
        : <span className="cell-tags is-none"><Icon name="plus" size="sm" /></span>}
      options={orderedTags.map((label) => ({ value: label.name, label: label.name }))}
      onChange={(labels) => void setTaskLabels(item.id, [...item.labels.filter((label) => label.startsWith('est-')),
        ...(labels ?? orderedTags.map((label) => label.name))])} />;
    else if (column === 'project') {
      const project = allProjects[item.project_id];
      const section = item.section_id ? allSections[item.section_id] : undefined;
      const projectIcon = project ? projectIconOf(project) : null;
      /* A click opens the row's own move menu under the cell, so changing a
         task's project no longer needs the right-click menu. A task shown as a
         projection has no row to ask, and keeps the plain label. */
      const pick = (node: HTMLElement) => {
        const row = node.closest<HTMLElement>('[data-task-id]');
        if (!row) return;
        const box = node.closest<HTMLElement>('.table-cell')?.getBoundingClientRect() ?? node.getBoundingClientRect();
        row.dispatchEvent(new CustomEvent(ROW_PICK_PROJECT_EVENT, { detail: { x: box.right, y: box.bottom } }));
      };
      const label = section ? `${project?.name} / ${section.name}` : project?.name;
      content = project && !hideProject ? (
        <span className="meta"><span className={`proj${item.projection ? '' : ' proj-pick'}`} style={markerStyle(project.color)} title={label}
          {...(item.projection ? {} : {
            role: 'button', tabIndex: 0, 'aria-haspopup': 'menu' as const,
            'aria-label': `${label} · ${t('task.moveToProject')}`,
            onClick: (event: React.MouseEvent<HTMLElement>) => pick(event.currentTarget),
            onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault(); pick(event.currentTarget);
            },
          })}>
          {project.inbox_project ? <Icon name="inbox" size="sm" /> : projectIcon ? <ProjectIcon iconId={projectIcon} size="sm" /> : '#'}
          <span className="project-section-name">{project.name}{section ? ` / ${section.name}` : ''}</span>
        </span></span>
      ) : '';
    }
    else if (column === 'assignee') {
      /* The picker is the task window's own. A project nobody else is in has nobody to pick, and shows the plain unassigned mark. */
      content = alone ? <span className="assign-alone" title={t('table.assignNeedsShare')}><PersonAvatar id={null} /></span> : <AssigneeField projectId={item.project_id} value={item.responsible_uid}
        onChange={(next) => void assignTask(item.id, next)} iconOnly />;
    }
    else content = item.description;
    const frozen = freeze?.[column];
    return <div key={column} style={frozen !== undefined ? { left: frozen } : undefined} className={`table-cell table-${column}${frozen !== undefined ? ' cell-frozen' : ''}${column === 'date' ? ` tone-${isOverdue(item) ? 'late' : dateTone(item) ?? 'later'}` : ''}`}
      onClick={(event) => event.stopPropagation()} onMouseDown={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>{content}</div>;
  })}</>;
}
