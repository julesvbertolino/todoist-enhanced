import { useState, type ReactNode } from 'react';
/* The calendar's styles stay in the entry stylesheet: its chunk is lazy, and a late sheet would win over mobile.css. */
import './calendar.css';
import { Icon } from './Icon';
import { Select } from './Select';
import { MultiSelect } from './MultiSelect';
import { ColumnsMenu } from './ColumnsMenu';
import { AssigneeSelect } from './AssigneeFilter';
import { GROUP_ICON, GROUP_ORDER, SORT_ICON } from './DisplayMenu';
import { MODE_ICON } from './viewModes';
import { MatrixLayoutToggle, MatrixRules, usePageMatrix } from './MatrixRules';
import { useT } from '@/hooks/useT';
import { useStore } from '@/store/store';
import { markerStyle } from '@/domain/colors';
import { calendarPrefs } from '@/domain/calendar';
import { defaultViewPrefs } from '@/domain/types';
import { canStoreDurations } from '@/domain/estimates';
import type {
  CalendarPrefs, DisplayMode, DisplayPriority, GroupKey, Label, SortKey, ViewPrefs,
} from '@/domain/types';
import type { TranslationKey } from '@/i18n';

/**
 * What a view is made of, in three parts: the kind of view (and what is
 * particular to it: the width of a list, the columns of a table, the grid of a
 * calendar), how it is grouped and sorted, and what it filters out. Display
 * and the panels of saved views (#333) draw exactly this, so the two never
 * drift apart. Filters that take several values are dropdowns with
 * checkboxes, as the assignee one always was.
 */
export function DisplayFields({
  value, onChange, viewKey, modes, groups, sorts, tags, completedToggle = false, quickToggle = false, scheduledLabel, extraFilters, showChanged = false,
}: {
  value: ViewPrefs;
  onChange: (patch: Partial<ViewPrefs>) => void;
  viewKey: string;
  modes: DisplayMode[];
  groups: GroupKey[];
  sorts: SortKey[];
  /** The tags to offer: those of the page, plus any already chosen. */
  tags: Label[];
  completedToggle?: boolean;
  /** The page draws the Quick tasks group: offers its switch, which is the same global setting as in Settings. */
  quickToggle?: boolean;
  /** The words of the "include scheduled tasks" switch, where the page has one. */
  scheduledLabel?: TranslationKey;
  /** Filters only some pages have, such as the workspace. */
  extraFilters?: ReactNode;
  showChanged?: boolean;
}) {
  const { t } = useT();
  const [tagMode, setTagMode] = useState<'include' | 'exclude'>('include');
  const estimateStorage = useStore((s) => s.prefs.estimateStorage);
  const user = useStore((s) => s.snapshot.user);
  const demo = useStore((s) => s.demo);
  const showQuickGroup = useStore((s) => s.prefs.showQuickGroup);
  const setPrefs = useStore((s) => s.setPrefs);
  const isCalendar = value.mode === 'calendar';
  const calendar = calendarPrefs(value, viewKey);
  const defaultCalendar = calendarPrefs(defaultViewPrefs(viewKey), viewKey);
  const setCalendar = (patch: Partial<CalendarPrefs>) => onChange({ calendar: { ...calendar, ...patch } });
  const matrix = usePageMatrix(value.matrix, (next) => onChange({ matrix: next }));
  const filters = value.filters;
  const base = defaultViewPrefs(viewKey);
  const changed = (a: unknown, b: unknown) => showChanged && JSON.stringify(a) !== JSON.stringify(b);
  const setFilters = (patch: Partial<ViewPrefs['filters']>) => onChange({ filters: { ...filters, ...patch } });
  const shownGroup = groups.includes(value.group) ? value.group : groups[0];

  const priorityOptions = ([1, 2, 3, 4] as const).map((p) => ({
    value: String(p), label: `P${p}`, visual: <Icon name="flag" size="sm" style={{ color: `var(--p${p})` }} />,
  }));
  const tagOptions = tags.map((label) => ({
    value: label.name, label: label.name,
    visual: <Icon name="tag" size="sm" className="taglabel" style={markerStyle(label.color, false)} />,
  }));

  return (
    <div className="dfields">
      <div className="segmented display-modes" role="group" aria-label={t('display.kind')}>
        {modes.map((mode) => (
          <button key={mode} type="button" aria-pressed={value.mode === mode} title={t(`toolbar.${mode}` as TranslationKey)} onClick={() => onChange({ mode })}>
            <Icon name={MODE_ICON[mode]} size="sm" />
            <small>{t(`toolbar.${mode}` as TranslationKey)}</small>
          </button>
        ))}
      </div>

      {value.mode === 'list' && (
        <div className="panelrow display-fullwidth">
          <span><Icon name="full-width" size="sm" /> {t('toolbar.fullWidth')}</span>
          <button type="button" className="switch" role="switch" aria-checked={value.fullWidth === true} aria-label={t('toolbar.fullWidth')}
            onClick={() => {
              const page = document.querySelector<HTMLElement>('.screen.active .page');
              page?.classList.add('is-changing-width');
              window.setTimeout(() => page?.classList.remove('is-changing-width'), 400);
              onChange({ fullWidth: value.fullWidth !== true });
            }} />
        </div>
      )}
      {value.mode === 'table' && (
        <div className="dfield-stack">
          <ColumnsMenu value={value} onChange={(patch) => onChange(patch)} />
          <Select ariaLabel={t('table.coloration')} value={value.tableColoration ?? 'none'}
            options={(['none', 'priority', 'date', 'project'] as const).map((option) => ({ value: option, label: t(option === 'none' ? 'table.noColoration' : option === 'priority' ? 'table.priorityColors' : option === 'date' ? 'table.dateColors' : 'table.projectColors'), icon: ({ none: 'palette', priority: 'flag', date: 'calendar', project: 'project' } as const)[option] }))}
            onChange={(option) => onChange({ tableColoration: option as NonNullable<ViewPrefs['tableColoration']> })} />
          <div className="panelrow display-fullwidth">
            <span><Icon name="wrap-text" size="sm" /> {t('table.wrap')}</span>
            <button type="button" className="switch" role="switch" aria-checked={value.tableWrap === true} aria-label={t('table.wrap')}
              onClick={() => onChange({ tableWrap: value.tableWrap !== true })} />
          </div>
        </div>
      )}
      {value.mode === 'matrix' && (
        <div className="dfield-stack matrix-display-settings">
          <MatrixLayoutToggle scope={matrix} />
        </div>
      )}
      {isCalendar && (
        <div className="calendar-display-settings">
          <div className="segmented small calendar-presentations" role="group" aria-label={t('calendar.presentation')}>
            {(['3-days', 'week', 'month'] as const).map((option) => (
              <button key={option} type="button" aria-pressed={calendar.presentation === option} onClick={() => setCalendar({ presentation: option })}>
                <small>{t(`calendar.${option}`)}</small>
              </button>
            ))}
          </div>
          <Select ariaLabel={t('calendar.coloration')} value={calendar.coloration}
            options={(['priority', 'project', 'tag'] as const).map((option) => ({ value: option, label: t(`calendar.colorBy.${option}`), icon: ({ priority: 'flag', project: 'project', tag: 'tag' } as const)[option] }))}
            onChange={(option) => setCalendar({ coloration: option as CalendarPrefs['coloration'] })} />
          <div className="display-toggles">
            {(['futureOccurrences', 'completed'] as const).map((key) => (
              <div className="panelrow" key={key}>
                <span><Icon name={key === 'completed' ? 'check' : 'repeat'} size="sm" /> {t(key === 'completed' ? 'calendar.completed' : 'calendar.future')}{showChanged && calendar[key] !== defaultCalendar[key] && <i className="display-changed" aria-hidden="true" />}</span>
                <button type="button" className="switch" role="switch" aria-checked={calendar[key]}
                  aria-label={t(key === 'completed' ? 'calendar.completed' : 'calendar.future')}
                  onClick={() => setCalendar({ [key]: !calendar[key] })} />
              </div>
            ))}
          </div>
          {estimateStorage !== 'duration' && <p className="calendar-pref-hint">{t('calendar.tagHint')}</p>}
        </div>
      )}

      <hr />
      <div className="panelgrid">
        {!isCalendar && value.mode !== 'matrix' && (
          <Select label={t('toolbar.group')} changed={showChanged && shownGroup !== base.group} value={shownGroup} onChange={(option) => onChange({ group: option as GroupKey })}
            options={[...groups].sort((a, b) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b)).map((group) => ({
              value: group, label: t(`group.${group}` as TranslationKey), icon: GROUP_ICON[group],
            }))} />
        )}
        <Select label={t('toolbar.sortBy')} changed={showChanged && value.sort !== base.sort} ariaLabel={t('toolbar.sortBy')} value={value.sort} onChange={(option) => onChange({ sort: option as SortKey })}
          options={sorts.map((sort) => ({
            value: sort,
            label: sort === 'manual' && !viewKey.startsWith('project:') ? t('sort.manualOrder') : t(`sort.${sort}` as TranslationKey),
            icon: SORT_ICON[sort],
          }))} />
      </div>

      <hr />
      <h5>{t('display.filters')}</h5>
      <div className="dfield-stack">
        {extraFilters}
        <AssigneeSelect changed={changed(filters.assignees, base.filters.assignees)} value={filters.assignees ?? null} onChange={(assignees) => setFilters({ assignees })} />
        <MultiSelect
          changed={changed(filters.priorities, base.filters.priorities)} icon="flag" maxSummaryLabels={4} label={t('filter.priorities')} allLabel={t('filter.anyPriority')} value={filters.priorities.length > 0 ? filters.priorities.map(String) : null}
          options={priorityOptions} onChange={(next) => setFilters({ priorities: next ? next.map(Number) as DisplayPriority[] : [] })}
        />
        <MultiSelect
          changed={changed(filters.estimated, base.filters.estimated)} icon="clock" label={t('filter.estimated')} allLabel={t('filter.allEstimates')} value={filters.estimated === null ? null : [filters.estimated ? 'yes' : 'no']}
          options={[{ value: 'yes', label: t('filter.isEstimated') }, { value: 'no', label: t('filter.isUnestimated') }]}
          onChange={(next) => setFilters({ estimated: next && next.length === 1 ? next[0] === 'yes' : null })}
        />
        <MultiSelect
          changed={changed(filters.labels, base.filters.labels) || changed(filters.excludeLabels ?? [], base.filters.excludeLabels ?? [])}
          icon="tag" include label={t('filter.labels')} allLabel={tagMode === 'include' ? t('filter.anyTag') : t('filter.noExcludedTag')}
          value={(tagMode === 'include' ? filters.labels : filters.excludeLabels ?? []).length ? (tagMode === 'include' ? filters.labels : filters.excludeLabels ?? []) : null}
          summaryOverride={[
            filters.labels.length ? `${t('filter.tagsInclude')}: ${filters.labels.join(', ')}` : '',
            filters.excludeLabels?.length ? `${t('filter.tagsExclude')}: ${filters.excludeLabels.join(', ')}` : '',
          ].filter(Boolean).join(' · ') || t('filter.anyTag')}
          options={tagOptions} emptyMessage={t('detail.noTags')}
          popupHeader={<div className="segmented small tag-filter-mode" role="group" aria-label={t('table.menu.tagMode')}>
            {(['include', 'exclude'] as const).map((mode) => <button key={mode} type="button" className={mode === tagMode ? 'on' : ''} aria-pressed={mode === tagMode} onClick={() => setTagMode(mode)}>
              {t(mode === 'include' ? 'filter.tagsInclude' : 'filter.tagsExclude')} {mode === 'include' ? (filters.labels.length || '') : (filters.excludeLabels?.length || '')}
            </button>)}
          </div>}
          popupFooter={(filters.labels.length > 0 || (filters.excludeLabels?.length ?? 0) > 0) ? <button type="button" className="tag-filter-clear" onClick={() => setFilters({ labels: [], excludeLabels: [] })}>{t('table.menu.clearFilter')}</button> : undefined}
          onChange={(next) => tagMode === 'include'
            ? setFilters({ labels: next ?? [], excludeLabels: (filters.excludeLabels ?? []).filter((name) => !next?.includes(name)) })
            : setFilters({ excludeLabels: next ?? [], labels: filters.labels.filter((name) => !next?.includes(name)) })}
        />
        {viewKey !== 'today' && viewKey !== 'upcoming' && <Select inlineFilter={{ label: t('dateFilter.date'), icon: 'calendar' }} ariaLabel={t('dateFilter.date')} value={filters.date ?? 'all'} changed={changed(filters.date ?? 'all', 'all')} onChange={(date) => setFilters({ date: date as NonNullable<typeof filters.date> })}
          options={(['all', 'overdue', 'today', 'week', 'next7', 'month', 'next30', 'none'] as const).map((id) => ({ value: id, label: t(id === 'none' ? 'dateFilter.noneDate' : `dateFilter.${id}`) }))} />}
        {(demo || canStoreDurations(user)) && <Select inlineFilter={{ label: t('dateFilter.deadline'), icon: 'deadline' }} ariaLabel={t('dateFilter.deadline')} value={filters.deadline ?? 'all'} changed={changed(filters.deadline ?? 'all', 'all')} onChange={(deadline) => setFilters({ deadline: deadline as NonNullable<typeof filters.deadline> })}
          options={(['all', 'overdue', 'today', 'week', 'next7', 'month', 'next30', 'none'] as const).map((id) => ({ value: id, label: t(id === 'none' ? 'dateFilter.noneDeadline' : `dateFilter.${id}`) }))} />}
        <Select inlineFilter={{ label: t('dateFilter.created'), icon: 'clock' }} ariaLabel={t('dateFilter.created')} value={filters.created ?? 'all'} changed={changed(filters.created ?? 'all', 'all')} onChange={(created) => setFilters({ created: created as NonNullable<typeof filters.created> })}
          options={(['all', 'today', 'last7', 'last30'] as const).map((id) => ({ value: id, label: t(id === 'all' ? 'dateFilter.anyTime' : `dateFilter.${id}`) }))} />
      </div>
      <div className="display-toggles">
        {scheduledLabel && (
          <div className="panelrow">
            <span><Icon name="calendar" size="sm" /> {t(scheduledLabel)}{changed(filters.includeScheduled, base.filters.includeScheduled) && <i className="display-changed" aria-hidden="true" />}</span>
            <button type="button" className="switch" role="switch" aria-checked={filters.includeScheduled} aria-label={t(scheduledLabel)}
              onClick={() => setFilters({ includeScheduled: !filters.includeScheduled })} />
          </div>
        )}
        <div className="panelrow">
          <span><Icon name="list" size="sm" /> {t('filter.showSubtasks')}{changed(filters.showSubtasks, base.filters.showSubtasks) && <i className="display-changed" aria-hidden="true" />}</span>
          <button type="button" className="switch" role="switch" aria-checked={filters.showSubtasks} aria-label={t('filter.showSubtasks')}
            onClick={() => setFilters({ showSubtasks: !filters.showSubtasks })} />
        </div>
        {quickToggle && !isCalendar && (
          <div className="panelrow" title={t('display.quickTasksHint')}>
            <span><Icon name="clock" size="sm" /> {t('display.quickTasks')}</span>
            <button type="button" className="switch" role="switch" aria-checked={showQuickGroup} aria-label={t('display.quickTasks')}
              onClick={() => setPrefs({ showQuickGroup: !showQuickGroup })} />
          </div>
        )}
        {completedToggle && !isCalendar && (
          <div className="panelrow">
            <span><Icon name="check" size="sm" /> {t('filter.showCompleted')}{changed(filters.showCompleted, base.filters.showCompleted) && <i className="display-changed" aria-hidden="true" />}</span>
            <button type="button" className="switch" role="switch" aria-checked={filters.showCompleted} aria-label={t('filter.showCompleted')}
              onClick={() => setFilters({ showCompleted: !filters.showCompleted })} />
          </div>
        )}
      </div>
      {value.mode === 'matrix' && (
        <>
          <hr />
          <MatrixRules scope={matrix} />
        </>
      )}
    </div>
  );
}
