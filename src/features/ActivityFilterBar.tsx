import { useMemo, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Select, type SelectOption } from '@/components/Select';
import { WorkspaceAvatar } from '@/components/WorkspaceFilter';
import { assigneeName } from '@/domain/assignees';
import { KIND_FILTERS, NO_FILTERS, PERIODS, PERSONAL_WORKSPACE, type ActivityFilters } from '@/domain/activity';
import { useStore } from '@/store/store';
import type { ActivityT } from './activityText';

const KIND_ICON: Record<string, IconName> = { all: 'list', added: 'plus', updated: 'edit', completed: 'check', uncompleted: 'repeat', moved: 'arrow-right', deleted: 'trash', comment: 'comment' };

interface Props {
  surface: 'task' | 'project' | 'global';
  filters: ActivityFilters;
  setFilters: (f: ActivityFilters) => void;
  t: ActivityT;
  showPeople: boolean;
  personIds: string[];
}

type Key = 'kind' | 'project' | 'workspace' | 'person' | 'tag' | 'period';

/** One filter: a chip that says what it filters while nothing is chosen, and what it is set to afterwards. */
function FilterChip({ name, icon, set, onClear, clearLabel, children }: { name: string; icon: IconName; set: boolean; onClear: () => void; clearLabel: string; children: (face: { chipIcon?: ReactNode }) => ReactNode; name_?: string }) {
  return (
    <span className={`actf${set ? ' set' : ''}`} data-filter={name}>
      {children({ chipIcon: set ? undefined : <Icon name={icon} size="sm" /> })}
      {set && <button type="button" className="actf-x" aria-label={clearLabel} title={clearLabel} onClick={onClear}><Icon name="close" size="sm" /></button>}
    </span>
  );
}

export function ActivityFilterBar({ surface, filters, setFilters, t, showPeople, personIds }: Props) {
  const snapshot = useStore((s) => s.snapshot);
  const global = surface === 'global';
  const me = snapshot.user?.id ?? null;
  const set = (patch: Partial<ActivityFilters>) => setFilters({ ...filters, ...patch });

  const kindOptions = useMemo<SelectOption[]>(() => KIND_FILTERS.map((k) => ({ value: k, label: t(`kind.${k}` as 'kind.all'), icon: KIND_ICON[k], face: k === 'all' ? t('name.kind') : undefined })), [t]);
  const projectOptions = useMemo<SelectOption[]>(() => [
    { value: '', label: t('allProjects'), icon: 'project', face: t('name.project') },
    ...Object.values(snapshot.projects).filter((p) => !p.is_deleted && !p.is_archived && !p.inbox_project)
      .sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.id, label: p.name, marker: p.color })),
  ], [snapshot.projects, t]);
  const workspaceOptions = useMemo<SelectOption[]>(() => {
    const spaces = Object.values(snapshot.workspaces).filter((w) => !w.is_deleted && !w.is_archived);
    return spaces.length ? [
      { value: '', label: t('allWorkspaces'), icon: 'group', face: t('name.workspace') },
      { value: PERSONAL_WORKSPACE, label: t('personal'), visual: <WorkspaceAvatar id={PERSONAL_WORKSPACE} name={t('personal')} logo={snapshot.user?.avatar_big} /> },
      ...spaces.map((w) => ({ value: w.id, label: w.name, visual: <WorkspaceAvatar id={w.id} name={w.name} logo={w.logo_big} /> })),
    ] : [];
  }, [snapshot.workspaces, snapshot.user?.avatar_big, t]);
  const tagOptions = useMemo<SelectOption[]>(() => {
    const labels = Object.values(snapshot.labels).filter((l) => !l.is_deleted);
    return labels.length ? [{ value: '', label: t('allTags'), icon: 'tag', face: t('name.tag') }, ...labels.sort((a, b) => a.name.localeCompare(b.name)).map((l) => ({ value: l.name, label: l.name, icon: 'tag' as IconName }))] : [];
  }, [snapshot.labels, t]);
  const personOptions = useMemo<SelectOption[]>(() => [
    { value: '', label: t('everyone'), icon: 'user', face: t('name.person') },
    ...personIds.map((id) => ({ value: id, label: id === me ? t('you') : assigneeName(snapshot, id, t('someone')), face: id === me ? undefined : assigneeName(snapshot, id, t('someone')).split(' ')[0], visual: <PersonAvatar id={id} decorative /> })),
  ], [personIds, me, snapshot, t]);
  const periodOptions = useMemo<SelectOption[]>(() => PERIODS.map((p) => ({ value: p, label: t(`period.${p}` as 'period.7d'), icon: 'calendar' })), [t]);

  const all: { key: Key; name: string; icon: IconName; show: boolean; value: string; options: SelectOption[]; apply: (v: string) => void; set: boolean }[] = [
    { key: 'kind', name: t('name.kind'), icon: KIND_ICON.all, show: true, value: filters.kind, options: kindOptions, apply: (v) => set({ kind: v as ActivityFilters['kind'] }), set: filters.kind !== 'all' },
    { key: 'workspace', name: t('name.workspace'), icon: 'group', show: global && workspaceOptions.length > 0, value: filters.workspace ?? '', options: workspaceOptions, apply: (v) => set({ workspace: v || null }), set: filters.workspace !== null },
    { key: 'project', name: t('name.project'), icon: 'project', show: global, value: filters.project ?? '', options: projectOptions, apply: (v) => set({ project: v || null }), set: filters.project !== null },
    { key: 'tag', name: t('name.tag'), icon: 'tag', show: global && tagOptions.length > 0, value: filters.tag ?? '', options: tagOptions, apply: (v) => set({ tag: v || null }), set: filters.tag !== null },
    { key: 'person', name: t('name.person'), icon: 'user', show: showPeople, value: filters.person ?? '', options: personOptions, apply: (v) => set({ person: v || null }), set: filters.person !== null },
    { key: 'period', name: t('name.period'), icon: 'calendar', show: true, value: filters.period, options: periodOptions, apply: (v) => set({ period: v as ActivityFilters['period'] }), set: filters.period !== NO_FILTERS.period },
  ];
  const visible = all.filter((f) => f.show);
  const clearOne = (key: Key) => set({ [key]: NO_FILTERS[key] } as Partial<ActivityFilters>);

  const chip = (f: (typeof all)[number]) => (
    <FilterChip key={f.key} name={f.key} icon={f.icon} set={f.set} onClear={() => clearOne(f.key)} clearLabel={`${t('clearOne')} (${f.name})`}>
      {(face) => <Select variant="chip" ariaLabel={`${f.name}: ${f.options.find((o) => o.value === f.value)?.label ?? ''}`} popupClassName="act-pop" value={f.value} options={f.options} onChange={f.apply} {...face} />}
    </FilterChip>
  );
  /** The chips on one row. Each clears itself; "Clear filters" only appears once two are set. */
  const row = (
    <div className="actf-row" role="group" aria-label={t('filters')}>
      {visible.map(chip)}
    </div>
  );

  return <div className="act-filterbar">{row}</div>;
}
