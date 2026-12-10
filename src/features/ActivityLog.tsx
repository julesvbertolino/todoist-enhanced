import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './activity.css';
import { Icon, type IconName } from '@/components/Icon';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Select, type SelectOption } from '@/components/Select';
import { textDiff, withContext } from '@/domain/textDiff';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { toDisplayPriority } from '@/domain/types';
import { assigneeName } from '@/domain/assignees';
import { formatDayHeading, formatRelativeDay } from '@/domain/dates';
import { markerStyle } from '@/domain/colors';
import { intlDate } from '@/lib/intl';
import { projectPeople } from '@/domain/sharing';
import {
  changesOf, clip, groupByDay, groupByObject, isFiltered, KIND_FILTERS, matchesPlace, NO_FILTERS, PERIODS, PERSONAL_WORKSPACE, queryFor, subjectOf, viaDisplay, viaOf, KNOWN_KINDS,
  type ActivityChange, type ActivityEvent, type ActivityFilters, type ActivityQuery,
} from '@/domain/activity';
import { activityText, type ActivityT } from './activityText';
import { useActivity } from './useActivity';

export type Surface = 'task' | 'project' | 'global';

interface Row {
  event: ActivityEvent;
  who: string; whoId: string | null; verb: string; subject: string;
  /** The task to open, when it still exists. */
  taskId: string | null;
  /** The task is completed now. */
  done: boolean;
  /** The task's priority as people read it, 1 (urgent) to 4. */
  priority: number;
  project: { name: string; color: string } | null;
  changes: Change[]; quote: string | null; via: string | null;
  tone: 'add' | 'done' | 'edit' | 'del' | 'info'; icon: IconName; time: Date;
}

/** A change too long for a line (a description, a long title) is shown as a diff, not as before → after. */
type Change = ActivityChange & { block?: boolean };
const isBlock = (c: ActivityChange, comment = false) => c.field === 'description' || (comment && c.field === 'content') || (c.field === 'content' && Math.max(c.from?.length ?? 0, c.to?.length ?? 0) > 60);

const KIND_ICON: Record<string, IconName> = { all: 'list', added: 'plus', updated: 'edit', completed: 'check', uncompleted: 'repeat', moved: 'arrow-right', deleted: 'trash', comment: 'comment' };

/** What each edited field looks like in a change line: date, priority, person, place. */
const FIELD_ICON: Record<string, IconName> = {
  due: 'calendar', priority: 'flag', assignee: 'user', content: 'edit', description: 'list', project: 'project', section: 'section',
};

const ICON: Record<string, IconName> = {
  added: 'plus', completed: 'check', uncompleted: 'repeat', deleted: 'trash', updated: 'edit', comment: 'comment',
  archived: 'export', unarchived: 'export', shared: 'user', left: 'logout', moved: 'arrow-right',
};
const TONE: Record<string, Row['tone']> = {
  added: 'add', completed: 'done', uncompleted: 'info', deleted: 'del', updated: 'edit', comment: 'info',
  archived: 'info', unarchived: 'info', shared: 'info', left: 'info', moved: 'edit',
};

function niceValue(change: ActivityChange, locale: 'en' | 'fr', t: ActivityT, value: string | null): string {
  if (!value) return change.field === 'assignee' ? t('to.nobody') : t('to.noDate');
  if (change.field === 'due' && /^\d{4}-\d{2}-\d{2}/.test(value)) return formatRelativeDay(new Date(`${value.slice(0, 10)}T12:00:00`), locale);
  return clip(value);
}

function useRows(events: ActivityEvent[], t: ActivityT, locale: 'en' | 'fr'): Row[] {
  const snapshot = useStore((s) => s.snapshot);
  return useMemo(() => events.map((event): Row => {
    const person = (id: string) => (id === snapshot.user?.id ? t('you') : assigneeName(snapshot, id, t('someone')));
    const whoId = event.initiator_id ?? null;
    const changes = event.event_type === 'updated' || event.event_type === 'moved'
      ? changesOf(event, { person, project: (id) => snapshot.projects[id]?.name ?? null, section: (id) => snapshot.sections[id]?.name ?? null })
      : [];
    const isComment = event.object_type === 'comment';
    const taskId = isComment ? event.parent_item_id ?? null : event.object_type === 'task' ? event.object_id : null;
    const live = taskId ? snapshot.items[taskId] : null;
    const subject = isComment ? (live?.content ?? t('aTask')) : subjectOf(event) ?? live?.content ?? (event.object_type === 'project' ? t('aProject') : t('aTask'));
    const projectId = event.parent_project_id ?? live?.project_id ?? null;
    const project = projectId ? snapshot.projects[projectId] : null;
    // An event type this version has no words for reads as a plain edit, never as its raw key.
    const kind = isComment ? 'comment' : KNOWN_KINDS.includes(event.event_type) ? event.event_type : 'updated';
    const verb = isComment ? t(event.event_type === 'updated' ? 'verb.commentEdited' : 'verb.comment')
      : kind === 'updated' ? t(changes.length === 1 ? (`verb.${changes[0].field}` as 'verb.due') : KNOWN_KINDS.includes(event.event_type) ? 'verb.updated' : 'verb.other')
        : t(`verb.${kind}` as 'verb.added');
    return {
      event, whoId, who: whoId ? person(whoId) : t('someone'), verb, subject,
      taskId: live && !live.is_deleted ? taskId : null,
      done: Boolean(live?.checked), priority: live ? toDisplayPriority(live.priority) : 4,
      project: project ? { name: project.name, color: project.color } : null,
      changes: changes.map((c): Change => (isBlock(c, isComment)
        ? { ...c, from: c.from?.trim() || null, to: c.to?.trim() || null, block: true }
        : { ...c, from: niceValue(c, locale, t, c.from), to: niceValue(c, locale, t, c.to) })),
      via: viaOf(event),
      quote: isComment && !changes.length ? (typeof event.extra_data?.content === 'string' ? event.extra_data.content : null) : null,
      tone: TONE[kind] ?? 'info', icon: ICON[kind] ?? 'edit', time: new Date(event.event_date),
    };
  }), [events, snapshot, t, locale]);
}

const clock = (d: Date, locale: 'en' | 'fr') =>
  intlDate(locale === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);

/* ---------- Pieces ---------- */

/* localStorage.activityRaw = 1: hovering a line shows Todoist's raw event, to see which fields it really sends. */
/* localStorage.activityHeader = sentence: the proposed card header, a sentence ("You edited the task …"), for comparing. */
const SENTENCE = (() => { try { return localStorage.getItem('activityHeader') === 'sentence'; } catch { return false; } })();
const RAW = (() => { try { return localStorage.getItem('activityRaw') === '1'; } catch { return false; } })();
function Via({ name }: { name: string }) {
  const { label, full } = viaDisplay(name);
  return <span className="act-via" title={label === full ? undefined : full}> (via {label})</span>;
}
function ProjectTag({ row }: { row: Row }) {
  if (!row.project) return null;
  return <span className="act-project"><span className="act-hash" style={markerStyle(row.project.color, false)}>#</span>{row.project.name}</span>;
}
/** A text of a few lines: two are shown, and a button opens the rest, only when there is a rest. */
function Clamped({ text, className, t }: { text: string; className: string; t: ActivityT }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return undefined;
    const measure = () => setOver(el.scrollHeight > el.clientHeight + 1);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [text, open]);
  return (
    <div className="act-clamp">
      <p ref={ref} className={`${className}${open ? ' open' : ''}`}>{text}</p>
      {(over || open) && <button type="button" className="act-more" aria-expanded={open} onClick={(e) => { e.preventDefault(); setOpen(!open); }}>{open ? t('showLess') : t('showMore')}</button>}
    </div>
  );
}

/** − before, + after, with the changed words marked; two lines each until opened. */
function DiffBlock({ change, t }: { change: Change; t: ActivityT }) {
  const [open, setOpen] = useState(false);
  const full = useMemo(() => textDiff(change.from ?? '', change.to ?? ''), [change.from, change.to]);
  const cut = useMemo(() => withContext(full), [full]);
  const lines = (change.from ?? '').split('\n').length > 1 || (change.to ?? '').split('\n').length > 1;
  const long = lines || Math.max(change.from?.length ?? 0, change.to?.length ?? 0) > 120;
  const d = open || !long ? full : cut;
  const line = (sign: '-' | '+', body: string) => (
    <div className={`act-diffline ${sign === '-' ? 'del' : 'add'}`}>
      <span className="act-sign" aria-hidden>{sign === '-' ? '−' : '+'}</span>
      <span className="sr-only">{sign === '-' ? t('removed') : t('added')}</span>
      <span className={`act-difftext${open || !long ? ' open' : ''}`}>{d.pre}{body && <mark>{body}</mark>}{d.post}</span>
    </div>
  );
  return (
    <div className="act-diff">
      {change.from ? line('-', d.del) : null}
      {change.to ? line('+', d.ins) : null}
      {long && <button type="button" className="act-more" aria-expanded={open} onClick={(e) => { e.preventDefault(); setOpen(!open); }}>{open ? t('showLess') : t('showMore')}</button>}
    </div>
  );
}
function Changes({ row, t, diff }: { row: Row; t: ActivityT; diff?: boolean }) {
  if (!row.changes.length) return null;
  return <div className={`act-changes${diff ? ' diff' : ''}`}>{row.changes.map((c) => (c.block
    ? <DiffBlock key={c.field} change={c} t={t} />
    : (
      <span className="act-change" key={c.field} title={t(`field.${c.field}` as 'field.due')}>
        {c.field !== 'due' && c.field !== 'assignee' && <Icon name={FIELD_ICON[c.field] ?? 'edit'} size="sm" className="act-fieldicon" />}
        {diff && <span className="act-field">{t(`field.${c.field}` as 'field.due')}</span>}
        {c.field === 'assignee' && <PersonAvatar id={c.fromId ?? null} decorative />}
        {c.field === 'due' && <Icon name="calendar" size="sm" className="act-fieldicon" />}
        <s className="act-from">{c.from}</s><Icon name="arrow-right" size="sm" />
        {c.field === 'assignee' && <PersonAvatar id={c.toId ?? null} decorative />}
        {c.field === 'due' && <Icon name="calendar" size="sm" className="act-fieldicon" />}
        <span className="act-to">{c.to}</span>
      </span>
    )))}</div>;
}
interface DesignProps { rows: Row[]; t: ActivityT; locale: 'en' | 'fr'; surface: Surface; onOpen?: (id: string) => void }

function dayRows(rows: Row[]) {
  const byId = new Map(rows.map((r) => [r.event.id, r]));
  return groupByDay(rows.map((r) => r.event)).map((g) => ({ day: g.day, date: new Date(g.events[0].event_date), rows: g.events.map((e) => byId.get(e.id)!) }));
}

/* ---------- The list: a day's changes to one task, read as one thing ---------- */
function Grouped({ rows, t, locale, surface, onOpen }: DesignProps) {
  const byId = new Map(rows.map((r) => [r.event.id, r]));
  return <div className="act act-d">{dayRows(rows).map((g) => (
    <section key={g.day} className="act-day">
      <h4 className="act-dayhead">{formatDayHeading(g.date, locale)}</h4>
      {groupByObject(g.rows.map((r) => r.event)).map((group) => {
        const list = group.events.map((e) => byId.get(e.id)!);
        const first = list[0];
        const people = [...new Set(list.map((r) => r.whoId))];
        const single = list.length === 1;
        const title = list.find((r) => r.event.object_type !== 'comment')?.subject ?? first.subject;
        return (
          <details key={group.key} className="act-group" open>
            <summary title={RAW ? JSON.stringify(list.map((r) => r.event)) : undefined}>
              <span className="act-people">{people.slice(0, 3).map((id) => <PersonAvatar key={id ?? 'none'} id={id} decorative />)}</span>
              {SENTENCE ? (() => {
                const names = [...new Set(list.map((r) => r.who))];
                const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} ${t('and')} ${names[names.length - 1]}` : names[0];
                const isProject = first.event.object_type === 'project';
                const verb = single
                  ? (first.event.object_type === 'comment' ? t(first.event.event_type === 'updated' ? 'verb.commentEdited' : 'verb.comment') : first.event.event_type === 'added' ? t('verb.created') : first.verb)
                  : t('verb.updated');
                return (
                  <span className="act-grouptext">
                    <span className="act-sentence"><b className="act-who">{who}</b> {verb} {t(isProject ? 'the.project' : 'the.task')}{' '}
                      {isProject && first.project
                        ? <span className="act-hash act-mark" style={markerStyle(first.project.color, false)} aria-hidden>#</span>
                        : <span className={`check p${first.priority} act-mark act-check${first.done ? ' done' : ''}`} aria-hidden>{first.done && <Icon name="check" size="sm" />}</span>}
                      {first.taskId && onOpen
                        ? <button className="act-subject link" onClick={(e) => { e.preventDefault(); onOpen(first.taskId!); }}>{title}</button>
                        : <b className="act-subject">{title}</b>}
                      {surface === 'global' && !isProject && first.project && <><span className="act-sep" aria-hidden>·</span><ProjectTag row={first} /></>}
                      {first.via && <Via name={first.via} />}</span>
                    {!single && <span className="act-groupsub">{t('changes', { n: list.length })}</span>}
                  </span>
                );
              })() : (
              <span className="act-grouptext">
                <span className="act-grouptitle">
                  {first.event.object_type === 'project' && first.project
                    ? <span className="act-hash act-mark" style={markerStyle(first.project.color, false)} aria-hidden>#</span>
                    : <span className={`check p${first.priority} act-mark act-check${first.done ? ' done' : ''}`} aria-hidden>{first.done && <Icon name="check" size="sm" />}</span>}
                  {first.taskId && onOpen
                  ? <button className="act-subject link" onClick={(e) => { e.preventDefault(); onOpen(first.taskId!); }}>{title}</button>
                  : <span className="act-subject">{title}</span>}
                  {surface === 'global' && first.event.object_type !== 'project' && first.project && <><span className="act-sep" aria-hidden>·</span><ProjectTag row={first} /></>}</span>
                <span className="act-groupsub">
                  {single ? <><b className="act-who">{first.who}</b> {first.event.object_type === 'comment' ? t(first.event.event_type === 'updated' ? 'verb.commentEdited' : 'verb.commented') : first.verb}{first.via && <Via name={first.via} />}</> : <>{t('changes', { n: list.length })}{people.length > 1 ? ` · ${t('people', { n: people.length })}` : ''}</>}
                </span>
              </span>
              )}
              <time className="act-time">{clock(first.time, locale)}</time>
              {!single && <Icon name="caret" size="sm" className="act-caret" />}
            </summary>
            {!single && <ul className="act-steps">{list.map((row) => (
              <li key={row.event.id} className={`tone-${row.tone}`}>
                <span className="act-chip"><Icon name={row.icon} size="sm" /></span>
                <div className="act-text"><b className="act-who">{row.who}</b> {row.event.object_type === 'comment' ? t(row.event.event_type === 'updated' ? 'verb.commentEdited' : 'verb.commented') : row.verb}{row.via && <Via name={row.via} />}{row.changes.length > 0 && <Changes row={row} t={t} />}{row.quote && <Clamped text={row.quote} className="act-inlinequote" t={t} />}</div>
                <time className="act-time">{clock(row.time, locale)}</time>
              </li>
            ))}</ul>}
            {single && (first.changes.length > 0 || first.quote) && <div className="act-steps solo"><Changes row={first} t={t} />{first.quote && <Clamped text={first.quote} className="act-quote" t={t} />}</div>}
          </details>
        );
      })}
    </section>
  ))}</div>;
}

/* ---------- The log: toolbar, states, pages ---------- */

export interface ActivityLogProps {
  surface: Surface;
  /** What the log is about; the toolbar narrows it further. */
  scope: ActivityQuery;
  /** The project whose people the person filter offers; none on the global page. */
  projectId?: string | null;
  onOpen?: (id: string) => void;
  /** Whether the log is on screen; nothing is read while it is not. */
  active?: boolean;
}

export function ActivityLog({ surface, scope, projectId, onOpen, active = true }: ActivityLogProps) {
  const { locale } = useT();
  const t = useMemo(() => activityText(locale), [locale]);
  const snapshot = useStore((s) => s.snapshot);
  const [filters, setFilters] = useState<ActivityFilters>(NO_FILTERS);
  const people = useMemo(() => (projectId ? projectPeople(snapshot, projectId) : []), [snapshot, projectId]);
  const query = useMemo(() => queryFor(scope, filters), [scope, filters]);
  const log = useActivity(query, active);
  // Workspace and tag are not something Todoist filters on: they narrow what is loaded, and cost no request.
  const events = useMemo(() => {
    if (!filters.workspace && !filters.tag) return log.events;
    const place = {
      workspaceOf: (id: string) => snapshot.projects[id]?.workspace_id ?? null,
      labelsOf: (id: string) => snapshot.items[id]?.labels ?? null,
    };
    return log.events.filter((e) => matchesPlace(e, filters, place));
  }, [log.events, filters, snapshot.projects, snapshot.items]);
  const rows = useRows(events, t, locale);
  const filtered = isFiltered(filters);
  const global = surface === 'global';
  const projectOptions = useMemo<SelectOption[]>(() => [
    { value: '', label: t('allProjects') },
    ...Object.values(snapshot.projects).filter((p) => !p.is_deleted && !p.is_archived && !p.inbox_project)
      .sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.id, label: p.name, marker: p.color })),
  ], [snapshot.projects, t]);
  const workspaceOptions = useMemo<SelectOption[]>(() => {
    const spaces = Object.values(snapshot.workspaces).filter((w) => !w.is_deleted && !w.is_archived);
    return spaces.length ? [{ value: '', label: t('allWorkspaces') }, { value: PERSONAL_WORKSPACE, label: t('personal') },
      ...spaces.map((w) => ({ value: w.id, label: w.name }))] : [];
  }, [snapshot.workspaces, t]);
  const tagOptions = useMemo<SelectOption[]>(() => {
    const labels = Object.values(snapshot.labels).filter((l) => !l.is_deleted);
    return labels.length ? [{ value: '', label: t('allTags') }, ...labels.sort((a, b) => a.name.localeCompare(b.name)).map((l) => ({ value: l.name, label: l.name }))] : [];
  }, [snapshot.labels, t]);
  const periodOptions = useMemo<SelectOption[]>(() => PERIODS.map((p) => ({ value: p, label: t(`period.${p}` as 'period.7d') })), [t]);
  const free = snapshot.user?.is_premium === false;

  // A task's own log has no use for the person filter unless the project is shared.
  const showPeople = people.length > 1 || (surface === 'global' && Object.keys(snapshot.collaborators).length > 0);
  const personOptions = surface === 'global'
    ? [snapshot.user?.id, ...Object.keys(snapshot.collaborators)].filter(Boolean) as string[]
    : people.map((p) => p.id);

  useEffect(() => { setFilters(NO_FILTERS); }, [scope.objectId, scope.parentProjectId]);

  const empty = log.status === 'ready' && rows.length === 0;
  const first = log.status === 'loading';

  return (
    <div className={`activitylog surface-${surface}`}>
      <div className="act-toolbar">
        <div className="act-kinds" role="group" aria-label={t('filters')}>
          {KIND_FILTERS.map((k) => (
            <button key={k} type="button" className="chip" aria-pressed={filters.kind === k} onClick={() => setFilters({ ...filters, kind: k })}>
              <Icon name={KIND_ICON[k]} size="sm" />{t(`kind.${k}` as 'kind.all')}
            </button>
          ))}
        </div>
        <div className="act-selects">
          {global && (
            <Select variant="chip" ariaLabel={t('allProjects')} matchWidth value={filters.project ?? ''} chipIcon={<Icon name="project" size="sm" />}
              onChange={(v) => setFilters({ ...filters, project: v || null })} options={projectOptions} />
          )}
          {global && workspaceOptions.length > 0 && (
            <Select variant="chip" ariaLabel={t('allWorkspaces')} matchWidth value={filters.workspace ?? ''} chipIcon={<Icon name="group" size="sm" />}
              onChange={(v) => setFilters({ ...filters, workspace: v || null })} options={workspaceOptions} />
          )}
          {global && tagOptions.length > 0 && (
            <Select variant="chip" ariaLabel={t('allTags')} matchWidth value={filters.tag ?? ''} chipIcon={<Icon name="tag" size="sm" />}
              onChange={(v) => setFilters({ ...filters, tag: v || null })} options={tagOptions} />
          )}
          {showPeople && (
            <Select variant="chip" ariaLabel={t('everyone')} matchWidth value={filters.person ?? ''} chipIcon={<Icon name="user" size="sm" />}
              onChange={(person) => setFilters({ ...filters, person: person || null })}
              options={[{ value: '', label: t('everyone') }, ...personOptions.map((id) => ({ value: id, label: id === snapshot.user?.id ? t('you') : assigneeName(snapshot, id, t('someone')) }))]} />
          )}
          <Select variant="chip" ariaLabel={t('periodLabel')} matchWidth value={filters.period} chipIcon={<Icon name="calendar" size="sm" />}
            onChange={(period) => setFilters({ ...filters, period: period as ActivityFilters['period'] })} options={periodOptions} />
          {filtered && <button type="button" className="chip act-clear" onClick={() => setFilters(NO_FILTERS)}>{t('clear')}</button>}
        </div>
      </div>
      {(filters.workspace || filters.tag) && <p className="act-note act-scopenote">{t('moreFilters')}</p>}

      {first && (
        <div className="act-state loading" role="status" aria-live="polite">
          <span className="sr-only">{t('loading')}</span>
          {[0, 1, 2, 3, 4].map((i) => <div className="act-skel" key={i} aria-hidden><i /><span><b style={{ width: `${70 - i * 8}%` }} /><b style={{ width: `${40 - i * 4}%` }} /></span></div>)}
        </div>
      )}

      {log.status === 'limit' && (
        <div className="act-state" role="status"><Icon name="lock" /><h4>{t('limitTitle')}</h4><p>{t('limitBody')}</p></div>
      )}

      {log.status === 'error' && rows.length === 0 && (
        <div className="act-state" role="alert"><Icon name="warning" /><h4>{t('errorTitle')}</h4><p>{t('errorBody')}</p>
          <button className="btn sm" onClick={log.retry}>{t('retry')}</button></div>
      )}

      {empty && (
        <div className="act-state"><Icon name="clock" />
          <h4>{filtered ? t('emptyFiltered') : scope.objectType === 'task' && scope.objectId ? t('emptyTask') : surface === 'project' ? t('emptyProject') : t('emptyAll')}</h4>
          {log.hasMore && !log.capped && <button className="btn sm" disabled={log.status === 'more'} onClick={log.more}>{t('more')}</button>}
          {filtered && <button className="btn sm" onClick={() => setFilters(NO_FILTERS)}>{t('clear')}</button>}
        </div>
      )}

      {rows.length > 0 && <Grouped rows={rows} t={t} locale={locale} surface={surface} onOpen={onOpen} />}

      {rows.length > 0 && (
        <div className="act-foot">
          {log.hasMore && !log.capped && <button className="btn" disabled={log.status === 'more'} onClick={log.more}>{log.status === 'more' ? t('moreLoading') : t('more')}</button>}
          {log.capped && <p className="act-note">{t('capped')}</p>}
          {log.status === 'error' && <button className="btn sm" onClick={log.more}>{t('retry')}</button>}
          {!log.hasMore && free && <p className="act-note"><Icon name="lock" size="sm" /> {t('freeNote')}</p>}
          <p className="act-count-note">{t('shown', { n: rows.length })}</p>
        </div>
      )}
    </div>
  );
}
