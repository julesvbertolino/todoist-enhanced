import { Launch } from '@/components/Session';
import { EmptyState } from '@/components/EmptyState';
import { stepLabel, type Step } from '@/domain/steps';
import { LazyCalendar } from '@/components/LazySurfaces';
import { pageClass } from '@/domain/pageLayout';
import { InsightsButton } from '@/components/InsightsButton';
import { HireNote } from '@/components/HireNote';
import { useEffect, useMemo, useState } from 'react';
import { addDays } from 'date-fns';
import { useToday } from '@/hooks/useToday';
import { DayPicker, dayTitle } from '@/components/DayNav';
import { PageHeader } from '@/components/PageHeader';
import { SubtaskSortProvider, SubtasksProvider } from '@/components/TaskRow';
import { DisplayMenu } from '@/components/DisplayMenu';
import { PomodoroButton } from '@/components/PomodoroButton';
import { TaskGroup } from '@/components/TaskGroup';
import { ModeSurface } from '@/components/ModeSurface';
import { Icon } from '@/components/Icon';
import { TimePanel } from '@/components/TimePanel';
import { useT } from '@/hooks/useT';
import { useTimePill } from '@/hooks/useTimePill';
import { useData } from '@/hooks/useData';
import { useStore } from '@/store/store';
import { useConfirm } from '@/components/overlays/Confirm';
import { viewPrefs } from '@/store/prefs';
import { applyFilters, datedRoots, sortItems } from '@/store/selectors';
import { anytimeItems, bucketOf, groupWeek, weekItems } from '@/domain/views';
import { summariseLoad, weeklyCapacity } from '@/domain/load';
import { toApiDate, isToday } from '@/domain/dates';
import { dueForDate } from '@/domain/recurrence';
import { weekLabel } from '@/domain/types';
import { placementFor, type DropTarget, type TaskPlacement } from '@/domain/dnd';
import type { GroupKey, Item } from '@/domain/types';

/**
 * How much of the week this page is showing.
 *
 * 'all' is My week as the product intends it. The other two exist because the
 * sidebar can be set to separate Today from the rest, and a page that is not
 * showing the whole week must not measure itself against the whole week's
 * capacity or offer to drop work into a group it does not draw.
 */
export type WeekScope = 'all' | 'today' | 'anytime';

interface WeekViewProps {
  onOpen: (id: string) => void;
  onInsights: () => void;
  onUnestimated: (items?: Item[]) => void;
  onAddTaskTo: (placement: TaskPlacement) => void;
  scope?: WeekScope;
}

/**
 * My week — the home of the product.
 *
 * Today comes first, in the fixed order the spec sets: behind schedule, quick,
 * untimed, then timed. Anytime this week follows, holding the flexible work
 * that carries the `week` label but no day.
 */
/**
 * What a column's own heading fixes, and nothing else.
 *
 * Grouped by priority, My week knows the priority of every task in a column
 * and knows nothing at all about when it is meant to happen — so the line at
 * the bottom of that column fills the priority in and leaves the date and the
 * week label alone. The same for a project column and a tag column. A column
 * that fixes nothing the composer can be opened with gets no line.
 */
function addToGroupFor(group: GroupKey, key: string): TaskPlacement | undefined {
  if (group === 'step') return { labels: [stepLabel(key as Step)] };
  if (group === 'project') return { projectId: key };
  if (group === 'label' && key !== 'none') return { labels: [key] };
  if (group === 'priority') {
    const at = Number(key.replace('p', ''));
    if (at >= 1 && at <= 4) return { priority: at as 1 | 2 | 3 | 4 };
  }
  return undefined;
}

function WeekBody({
  onOpen, onInsights, onUnestimated, onAddTaskTo, scope = 'all',
}: WeekViewProps) {
  const { t, locale } = useT();
  const today = useToday();
  const timePill = useTimePill();
  const { snapshot, items, childrenOf } = useData(scope === 'today' ? 'today' : 'week');
  const prefs = useStore((s) => s.prefs);
  const updateMany = useStore((s) => s.updateMany);
  const hireNoteOpen = useStore((s) => s.hireNote);
  const confirm = useConfirm();
  /* Two pages, two sets of display preferences: a filter set on Today has no
     business following you to the rest of the week. */
  const viewKey = scope === 'today' ? 'today' : 'week';
  const current = viewPrefs(prefs, viewKey);
  /* Today can be moved to the days around it (#345). Another day is a plain
     list of what is planned that day: nothing is "behind schedule" on it. */
  const [offset, setOffset] = useState(0);
  useEffect(() => setOffset(0), [scope]);
  const day = useMemo(() => (scope !== 'anytime' && offset !== 0 ? addDays(today, offset) : null), [scope, offset, today]);
  const here: DropTarget = day ? { kind: 'day', date: day } : { kind: 'today' };
  const title = scope === 'today' ? dayTitle(day ? offset : 0, locale, t) : t('nav.week');
  /* The chevron sits after the title of Today, and after the Today group of This week. */
  const dayNav = scope !== 'anytime' && current.mode !== 'calendar' ? <DayPicker offset={offset} onChange={setOffset} /> : null;

  const pool = useMemo(() => {
    void today; // Re-evaluate the current time when the local day changes.
    const roots = datedRoots(items, snapshot, current.group, { subtasks: current.filters.showSubtasks, layout: current.group === 'none' ? true : prefs.showQuickGroup ? 'quick' : false, quick: prefs.showQuickGroup, quickThreshold: prefs.quickThreshold });
    const now = new Date();
    const inScope =
      scope === 'today' && day
        ? roots.filter((i) => bucketOf(i, day) === 'today')
        : scope === 'today'
        ? roots.filter((i) => {
            const bucket = bucketOf(i, now);
            return bucket === 'overdue' || bucket === 'today';
          })
        : scope === 'anytime'
          ? anytimeItems(roots, now)
          : day
            ? [...roots.filter((i) => bucketOf(i, day) === 'today'), ...anytimeItems(roots, now)]
            : weekItems(roots, now);
    return inScope;
  }, [items, snapshot, scope, day, current.group, current.filters.showSubtasks, prefs.showQuickGroup, prefs.quickThreshold, today]);
  const scoped = useMemo(
    () => applyFilters(pool, { ...current.filters, includeScheduled: true }, snapshot, childrenOf)
      .filter((item) => scope !== 'all' || current.filters.includeScheduled || !isToday(item, today)),
    [pool, current.filters, snapshot, childrenOf, scope, today],
  );

  /* With today's tasks switched off, an empty Today must go with them. Another day chosen from its heading stays. */
  const todayHidden = scope === 'all' && !day && !current.filters.includeScheduled;

  const groups = useMemo(
    () => {
      void today; // Refresh today’s groups at midnight without losing time-of-day precision.
      return groupWeek(scoped, day ?? new Date(), prefs.showQuickGroup, prefs.quickThreshold);
    },
    [scoped, prefs.showQuickGroup, prefs.quickThreshold, day, today],
  );

  /* Today is measured against today's hours, not the week's. A day page
     showing "12 % of capacity" would be describing a week it does not draw. */
  const capacity = scope === 'today'
    ? prefs.dailyCapacity[(day ?? today).getDay()]
    : weeklyCapacity(prefs.dailyCapacity, prefs.weeklyCapacityOverride);
  const load = useMemo(
    () => summariseLoad(scoped, childrenOf, capacity),
    [scoped, childrenOf, capacity],
  );

  async function rescheduleOverdue() {
    const affected = groups.overdue;
    if (affected.length === 0) return;
    // Moving several tasks at once is worth confirming, and the wording says
    // exactly where they land.
    const ok = await confirm({
      title: t('group.rescheduleAll'),
      body: t('task.rescheduleAllConfirm', { count: affected.length }),
      confirmLabel: t('group.rescheduleAll'),
    });
    if (!ok) return;

    const today = toApiDate(new Date());
    const week = weekLabel().toLowerCase();
    /* One request for the lot, shown at once, with one undo (#162): a request
       per task emptied the block at the speed of the network. */
    await updateMany(
      affected.map((item) => item.id),
      (item) => ({
        // A repeating task among them keeps its rule: this button catches up
        // on what is late, and a series being late is not a reason to end it.
        due: dueForDate(item.due, today),
        // Moving to today drops the `week` label, which would otherwise put
        // the same task in two groups at once.
        labels: item.labels.filter((l) => l.toLowerCase() !== week),
      }),
      t('task.rescheduledMany', { count: affected.length }),
    );
  }

  /* A week is drawn from every project at once, so the order it is put into
     is the one Todoist keeps for lists like this one. */
  const sortedGroup = (list: typeof scoped) => sortItems(list, current.sort, childrenOf, 'day', snapshot, prefs.workspaceOrder);
  /* Dropping a task into a place in a list is always offered, whatever the
     list is sorted by: it is how you ask this view for an order of your own,
     and the drop makes it manual rather than being refused for not being
     manual already. */
  const byHand = 'day' as const;

  /* The board shows the same five buckets the list does. Without this it fell
     back to the generic grouping, which for "no grouping" is a single column
     holding the whole week: a board with one column in it.

     An empty bucket stays as long as it is somewhere you can drop work, since
     an empty column is still a destination; Behind schedule and Scheduled
     today are neither, so an empty one is just noise. */
  const weekColumns = useMemo(() => {
    const today = [
      { id: 'overdue', title: t('group.overdue'), items: groups.overdue, accent: 'late' as const },
      ...(prefs.showQuickGroup
        /* Blue, and a place to look rather than somewhere to drop: a card is
           not made quick by being dragged here. */
        ? [{ id: 'quick', title: t('group.quick'), items: groups.quick, accent: 'quick' as const }]
        : []),
      { id: 'untimed', title: day ? title : t('group.untimed'), items: groups.untimed,
        dropTarget: here },
      { id: 'timed', title: t('group.timed'), items: groups.timed },
    ];
    const anytime = [
      { id: 'anytime', title: t('group.anytime'), items: groups.anytime,
        dropTarget: { kind: 'anytime' as const } },
    ];
    const columns =
      scope === 'today' ? today : scope === 'anytime' ? anytime : [...today, ...anytime];
    return columns
      .filter((column) => (column.items.length > 0 || column.dropTarget) && !(todayHidden && column.id === 'untimed'))
      .map((column) => ({
        ...column, items: sortItems(column.items, current.sort, childrenOf, 'day', snapshot, prefs.workspaceOrder),
        /* Each column a task can be added to has the line to do it, empty or full. */
        onAddTask: column.id === 'quick' ? (day ? undefined : () => onAddTaskTo(placementFor({ kind: 'quick' })))
          : column.id === 'untimed' || column.id === 'timed' ? () => onAddTaskTo(placementFor(here))
            : column.id === 'anytime' ? () => onAddTaskTo(placementFor({ kind: 'anytime' }))
              : undefined,
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- placementFor and onAddTaskTo are stable for a page.
  }, [groups, prefs.showQuickGroup, current.sort, childrenOf, snapshot, t, scope, day, todayHidden]);

  /* Whether one of the groups below is drawn with its own "Add task" line. */
  const quickLeads = current.group !== 'none' && prefs.showQuickGroup && groups.quick.length > 0;

  const hasAddLine = (scope !== 'anytime' && (
    (prefs.showQuickGroup && groups.quick.length > 0) || groups.untimed.length > 0 || groups.timed.length > 0 || hireNoteOpen
  )) || (scope !== 'today' && groups.anytime.length > 0);

  return (
    <div className={pageClass(current)}>
      <PageHeader
        name={title}
        icon={<Icon name={scope === 'today' ? 'calendar' : 'week'} />}
        recap
        hireNote={current.mode === 'board'}
        title={scope === 'today' && dayNav ? <>{title}{dayNav}</> : title}
        actions={
          <>
            <Launch page={`${viewKey}:${offset}`} items={weekColumns.flatMap((column) => column.items)} />
            <PomodoroButton />
            <DisplayMenu
              viewKey={viewKey}
              pageItems={current.mode === 'calendar' ? items : pool}
              modes={['list', 'board', 'table', 'calendar']}
              groups={['none', 'project', 'priority', 'label', 'step', 'estimate', 'day', 'month', 'year']}
              quickToggle
            />
            <InsightsButton onClick={onInsights} />
          </>
        }
        load={load}
        hideMetrics={current.mode === 'calendar'}
        onOpenUnestimated={load.unestimatedCount > 0 ? onUnestimated : undefined}
        time={timePill}
      />
      {current.mode !== 'calendar' && <TimePanel
        pageItems={scoped}
        pageLabel={title}
        onOpen={onOpen}
        onUnestimated={onUnestimated}
      />}

      {current.mode === 'list' && scoped.length === 0 && !hireNoteOpen ? (
        <EmptyState view={scope === 'today' ? 'today' : 'week'} onAdd={() => onAddTaskTo(placementFor(scope === 'today' ? here : { kind: 'anytime' }))} />
      ) : current.mode === 'calendar' ? (
        <LazyCalendar key={viewKey} viewKey={viewKey} items={items} onOpen={onOpen} onAddTaskTo={onAddTaskTo} />
      ) : current.mode === 'list' && current.group === 'none' ? (
        <div className="mode">
          {scope !== 'anytime' && (
          <>
          <TaskGroup
            title={t('group.overdue')}
            items={sortedGroup(groups.overdue)}
            childrenOf={childrenOf}
            onOpen={onOpen}
            reorderable={byHand}
            viewKey={viewKey}
            accent="late"
            /* Behind schedule takes no drop and no new task of its own:
               nothing is filed as late on purpose, and a task typed here would
               leave the group the moment it was saved. */
            actions={
              <button
                className="reschedule-overdue"
                aria-label={t('group.rescheduleAll')}
                onClick={() => void rescheduleOverdue()}
                title={t('group.rescheduleAll')}
              >
                <Icon name="calendar" size="sm" /><span>{t('group.rescheduleAll')}</span>
              </button>
            }
          />

          {prefs.showQuickGroup && (
            <TaskGroup
              title={t('group.quick')}
              items={sortedGroup(groups.quick)}
              childrenOf={childrenOf}
              onOpen={onOpen}
              reorderable={byHand}
              viewKey={viewKey}
              accent="quick"
              onAddTask={day ? undefined : () => onAddTaskTo(placementFor({ kind: 'quick' }))}
            />
          )}

          {(!todayHidden || hireNoteOpen) && <TaskGroup
            title={day ? dayTitle(offset, locale, t) : t('group.untimed')}
            titleExtra={scope === 'all' ? dayNav : undefined}
            items={sortedGroup(groups.untimed)}
            lead={hireNoteOpen ? <HireNote /> : undefined}
            /* The day picker lives in this heading: an empty day must not take it away (#612). */
            keepWhenEmpty={hireNoteOpen || (scope === 'all' && dayNav !== null)}
            childrenOf={childrenOf}
            onOpen={onOpen}
            reorderable={byHand}
            viewKey={viewKey}
            dropTarget={here}
            onAddTask={() => onAddTaskTo(placementFor(here))}
          />}

          <TaskGroup
            title={t('group.timed')}
            items={groups.timed}
            childrenOf={childrenOf}
            onOpen={onOpen}
            onAddTask={() => onAddTaskTo(placementFor(here))}
          />
          </>
          )}

          {scope !== 'today' && (
            <TaskGroup
              title={t('group.anytime')}
              items={sortedGroup(groups.anytime)}
              childrenOf={childrenOf}
              onOpen={onOpen}
              reorderable={byHand}
              viewKey={viewKey}
              dropTarget={{ kind: 'anytime' }}
              onAddTask={() => onAddTaskTo(placementFor({ kind: 'anytime' }))}
            />
          )}

          {/* A group is drawn only when it has tasks, and the line that adds one
              comes with it: an empty page, or a Today with only overdue tasks,
              still gets one, at the foot of the page. */}
          {!hasAddLine && (
            <button
              className="addline sectionadd"
              onClick={() => onAddTaskTo(placementFor(scope === 'today' ? here : { kind: 'anytime' }))}
            >
              <Icon name="plus" size="sm" />
              {t('nav.addTaskHere')}
            </button>
          )}
        </div>
      ) : (
        <ModeSurface
          items={quickLeads ? scoped.filter((item) => !groups.quick.includes(item)) : scoped}
          /* Grouped by something, the page still leads with Quick tasks, as the
             layout without grouping does. A task is in one place: Quick. */
          leadingGroups={quickLeads ? [{
            id: 'quick', title: t('group.quick'), accent: 'quick' as const,
            items: sortedGroup(groups.quick),
          }] : undefined}
          firstGroupLead={hireNoteOpen ? <HireNote /> : undefined}
          childrenOf={childrenOf}
          mode={current.mode}
          group={current.group}
          sort={current.sort}
          order="day"
          viewKey={viewKey}
          onOpen={onOpen}
          /* Only when nothing else was asked for: a board grouped by project
             is a board of projects, not of the week's buckets. */
          boardColumns={
            (current.mode === 'board' || current.mode === 'table') && current.group === 'none'
              ? weekColumns.map((column) => column.id !== 'overdue' || column.items.length === 0 ? column : {
                ...column,
                action: (
                  <button
                    className="reschedule-overdue"
                    aria-label={t('group.rescheduleAll')}
                    onClick={() => void rescheduleOverdue()}
                    title={t('group.rescheduleAll')}
                  >
                    <Icon name="calendar" size="sm" /><span>{t('group.rescheduleAll')}</span>
                  </button>
                ),
              })
              : undefined
          }
          addToGroup={(key) => {
            const place = addToGroupFor(current.group, key);
            return place && (() => onAddTaskTo(place));
          }}
        />
      )}
    </div>
  );
}

/**
 * The page, with the subtask filter in force around it.
 *
 * "Show subtasks" belongs to this view's display preferences, and the rows that
 * obey it are several components down; the context is set here, where the
 * preference is known, rather than passed through every group and column.
 */
export function WeekView(props: WeekViewProps) {
  const prefs = useStore((s) => s.prefs);
  const { filters, sort } = viewPrefs(prefs, props.scope === 'today' ? 'today' : 'week');
  return (
    <SubtasksProvider value={filters.showSubtasks}><SubtaskSortProvider value={sort}>
      <WeekBody {...props} />
    </SubtaskSortProvider></SubtasksProvider>
  );
}
