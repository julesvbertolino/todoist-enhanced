import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import './activity.css';
import { Icon, type IconName } from '@/components/Icon';
import { PersonAvatar } from '@/components/PersonAvatar';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { assigneeName } from '@/domain/assignees';
import { formatDayHeading, formatRelativeDay } from '@/domain/dates';
import { markerStyle } from '@/domain/colors';
import { intlDate } from '@/lib/intl';
import { projectPeople } from '@/domain/sharing';
import {
  changesOf, groupByDay, groupByObject, KIND_FILTERS, NO_FILTERS, PERIODS, queryFor, subjectOf, viaOf,
  type ActivityChange, type ActivityEvent, type ActivityFilters, type ActivityQuery,
} from '@/domain/activity';
import { activityText, type ActivityT } from './activityText';
import { useActivity, type ForcedState } from './useActivity';

export type Design = 'a' | 'b' | 'c' | 'd';
export const DESIGNS: Design[] = ['a', 'b', 'c', 'd'];
const DESIGN_NAMES: Record<Design, string> = { a: 'A · Journal', b: 'B · Compact', c: 'C · Changes', d: 'D · Grouped' };
const STATES: ForcedState[] = ['live', 'loading', 'empty', 'limit', 'error'];

/** Which design and which forced state are on, remembered on this device (prototype only). */
function stored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try { const v = localStorage.getItem(key) as T | null; return v && allowed.includes(v) ? v : fallback; } catch { return fallback; }
}
export function useDesign(): [Design, (d: Design) => void, ForcedState, (s: ForcedState) => void] {
  const [design, setDesign] = useState<Design>(() => stored('activityDesign', DESIGNS, 'd'));
  const [forced, setForced] = useState<ForcedState>(() => stored('activityState', STATES, 'live'));
  return [
    design, (d) => { setDesign(d); try { localStorage.setItem('activityDesign', d); } catch { /* private mode */ } },
    forced, (s) => { setForced(s); try { localStorage.setItem('activityState', s); } catch { /* private mode */ } },
  ];
}

export type Surface = 'task' | 'project' | 'global';

interface Row {
  event: ActivityEvent;
  who: string; whoId: string | null; verb: string; subject: string;
  /** The task to open, when it still exists. */
  taskId: string | null;
  project: { name: string; color: string } | null;
  changes: ActivityChange[]; quote: string | null; via: string | null;
  tone: 'add' | 'done' | 'edit' | 'del' | 'info'; icon: IconName; time: Date;
}

const ICON: Record<string, IconName> = {
  added: 'plus', completed: 'check', uncompleted: 'repeat', deleted: 'trash', updated: 'edit', comment: 'comment',
  archived: 'export', unarchived: 'export', shared: 'user', left: 'logout',
};
const TONE: Record<string, Row['tone']> = {
  added: 'add', completed: 'done', uncompleted: 'info', deleted: 'del', updated: 'edit', comment: 'info',
  archived: 'info', unarchived: 'info', shared: 'info', left: 'info',
};

function niceValue(change: ActivityChange, locale: 'en' | 'fr', t: ActivityT, value: string | null): string {
  if (!value) return change.field === 'assignee' ? t('to.nobody') : t('to.noDate');
  if (change.field === 'due' && /^\d{4}-\d{2}-\d{2}/.test(value)) return formatRelativeDay(new Date(`${value.slice(0, 10)}T12:00:00`), locale);
  return value;
}

function useRows(events: ActivityEvent[], t: ActivityT, locale: 'en' | 'fr'): Row[] {
  const snapshot = useStore((s) => s.snapshot);
  return useMemo(() => events.map((event): Row => {
    const person = (id: string) => (id === snapshot.user?.id ? t('you') : assigneeName(snapshot, id, t('someone')));
    const whoId = event.initiator_id ?? null;
    const changes = event.event_type === 'updated' ? changesOf(event, person) : [];
    const isComment = event.object_type === 'comment';
    const taskId = isComment ? event.parent_item_id ?? null : event.object_type === 'task' ? event.object_id : null;
    const live = taskId ? snapshot.items[taskId] : null;
    const subject = isComment ? (live?.content ?? t('aTask')) : subjectOf(event) ?? live?.content ?? (event.object_type === 'project' ? t('aProject') : t('aTask'));
    const projectId = event.parent_project_id ?? live?.project_id ?? null;
    const project = projectId ? snapshot.projects[projectId] : null;
    const kind = isComment ? 'comment' : event.event_type;
    const verb = isComment ? t('verb.comment')
      : kind === 'updated' ? t(changes.length === 1 ? (`verb.${changes[0].field}` as 'verb.due') : 'verb.updated')
        : t(`verb.${kind}` as 'verb.added');
    return {
      event, whoId, who: whoId ? person(whoId) : t('someone'), verb, subject,
      taskId: live && !live.is_deleted ? taskId : null,
      project: project ? { name: project.name, color: project.color } : null,
      changes: changes.map((c) => ({ ...c, from: c.from ? niceValue(c, locale, t, c.from) : niceValue(c, locale, t, null), to: c.to ? niceValue(c, locale, t, c.to) : niceValue(c, locale, t, null) })),
      via: viaOf(event),
      quote: isComment ? (typeof event.extra_data?.content === 'string' ? event.extra_data.content : null) : null,
      tone: TONE[kind] ?? 'info', icon: ICON[kind] ?? 'edit', time: new Date(event.event_date),
    };
  }), [events, snapshot, t, locale]);
}

const clock = (d: Date, locale: 'en' | 'fr') =>
  intlDate(locale === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);

/* ---------- Pieces every design shares ---------- */

/** Inside a task's own log, its title would be on every line: it is "this task". */
const InTask = createContext<string | null>(null);
function Subject({ row, onOpen }: { row: Row; onOpen?: (id: string) => void }) {
  const own = useContext(InTask);
  if (own && row.event.object_type === 'task') return <span className="act-subject own">{own}</span>;
  if (row.taskId && onOpen) return <button className="act-subject link" onClick={() => onOpen(row.taskId!)}>{row.subject}</button>;
  return <span className="act-subject">{row.subject}</span>;
}
/* localStorage.activityRaw = 1: hovering a line shows Todoist's raw event, to see which fields it really sends. */
const RAW = (() => { try { return localStorage.getItem('activityRaw') === '1'; } catch { return false; } })();
function Via({ name }: { name: string }) { return <span className="act-via"> (via {name})</span>; }
function Sentence({ row, onOpen }: { row: Row; onOpen?: (id: string) => void }) {
  return <span className="act-sentence" title={RAW ? JSON.stringify(row.event) : undefined}><b className="act-who">{row.who}</b> {row.verb} <Subject row={row} onOpen={onOpen} />{row.via && <Via name={row.via} />}</span>;
}
function ProjectTag({ row }: { row: Row }) {
  if (!row.project) return null;
  return <span className="act-project"><span className="act-hash" style={markerStyle(row.project.color, false)}>#</span>{row.project.name}</span>;
}
function Changes({ row, t, diff }: { row: Row; t: ActivityT; diff?: boolean }) {
  if (!row.changes.length) return null;
  return <div className={`act-changes${diff ? ' diff' : ''}`}>{row.changes.map((c) => (
    <span className="act-change" key={c.field}>
      {diff && <span className="act-field">{t(`field.${c.field}` as 'field.due')}</span>}
      <s className="act-from">{c.from}</s><Icon name="arrow-right" size="sm" /><span className="act-to">{c.to}</span>
    </span>
  ))}</div>;
}
interface DesignProps { rows: Row[]; t: ActivityT; locale: 'en' | 'fr'; surface: Surface; onOpen?: (id: string) => void }

function dayRows(rows: Row[]) {
  const byId = new Map(rows.map((r) => [r.event.id, r]));
  return groupByDay(rows.map((r) => r.event)).map((g) => ({ day: g.day, date: new Date(g.events[0].event_date), rows: g.events.map((e) => byId.get(e.id)!) }));
}

/* ---------- A · Journal: a rail of people, day by day ---------- */
function Journal({ rows, t, locale, surface, onOpen }: DesignProps) {
  return <div className="act act-a">{dayRows(rows).map((g) => (
    <section key={g.day} className="act-day">
      <h4 className="act-dayhead">{formatDayHeading(g.date, locale)}</h4>
      <ol className="act-rail">{g.rows.map((row) => (
        <li key={row.event.id} className={`act-item tone-${row.tone}`}>
          <span className="act-dot"><PersonAvatar id={row.whoId} decorative /><i className="act-badge"><Icon name={row.icon} size="sm" /></i></span>
          <div className="act-main">
            <div className="act-line"><Sentence row={row} onOpen={onOpen} /><time className="act-time">{clock(row.time, locale)}</time></div>
            {row.quote && <blockquote className="act-quote">{row.quote}</blockquote>}
            <Changes row={row} t={t} />
            {surface === 'global' && <ProjectTag row={row} />}
          </div>
        </li>
      ))}</ol>
    </section>
  ))}</div>;
}

/* ---------- B · Compact: one line per event, for scanning a long account ---------- */
function Compact({ rows, t, locale, surface, onOpen }: DesignProps) {
  return <div className="act act-b">{dayRows(rows).map((g) => (
    <section key={g.day} className="act-day">
      <h4 className="act-dayhead">{formatDayHeading(g.date, locale)}<span className="act-count">{g.rows.length}</span></h4>
      {g.rows.map((row) => (
        <div key={row.event.id} className={`act-row tone-${row.tone}`}>
          <time className="act-time">{clock(row.time, locale)}</time>
          <span className="act-chip"><Icon name={row.icon} size="sm" /></span>
          <div className="act-text">
            <Sentence row={row} onOpen={onOpen} />
            {row.changes.length > 0 && <Changes row={row} t={t} />}
            {row.quote && <span className="act-inlinequote">“{row.quote}”</span>}
          </div>
          {surface === 'global' ? <ProjectTag row={row} /> : <span />}
        </div>
      ))}
    </section>
  ))}</div>;
}

/* ---------- C · Changes: a card per event, before and after side by side ---------- */
function Cards({ rows, t, locale, surface, onOpen }: DesignProps) {
  return <div className="act act-c">{dayRows(rows).map((g) => (
    <section key={g.day} className="act-day">
      <h4 className="act-dayhead">{formatDayHeading(g.date, locale)}</h4>
      {g.rows.map((row) => (
        <article key={row.event.id} className={`act-card tone-${row.tone}`}>
          <header className="act-cardhead">
            <PersonAvatar id={row.whoId} decorative />
            <span className="act-sentence"><b className="act-who">{row.who}</b> {row.verb}{row.via && <Via name={row.via} />}</span>
            <time className="act-time">{clock(row.time, locale)}</time>
          </header>
          <div className="act-cardbody">
            <Subject row={row} onOpen={onOpen} />
            {row.quote && <blockquote className="act-quote">{row.quote}</blockquote>}
            <Changes row={row} t={t} diff />
            {surface === 'global' && <ProjectTag row={row} />}
          </div>
        </article>
      ))}
    </section>
  ))}</div>;
}

/* ---------- D · Grouped: a day's changes to one task, read as one thing ---------- */
function Grouped({ rows, t, locale, surface, onOpen }: DesignProps) {
  const byId = new Map(rows.map((r) => [r.event.id, r]));
  return <div className="act act-d">{dayRows(rows).map((g) => (
    <section key={g.day} className="act-day">
      <h4 className="act-dayhead">{formatDayHeading(g.date, locale)}</h4>
      {groupByObject(g.rows.map((r) => r.event)).map((group, index) => {
        const list = group.events.map((e) => byId.get(e.id)!);
        const first = list[0];
        const people = [...new Set(list.map((r) => r.whoId))];
        const single = list.length === 1;
        const title = list.find((r) => r.event.object_type !== 'comment')?.subject ?? first.subject;
        return (
          <details key={group.key} className="act-group" open={index === 0 || single}>
            <summary>
              <span className="act-people">{people.slice(0, 3).map((id) => <PersonAvatar key={id ?? 'none'} id={id} decorative />)}</span>
              <span className="act-grouptext">
                <span className="act-grouptitle">{first.taskId && onOpen
                  ? <button className="act-subject link" onClick={(e) => { e.preventDefault(); onOpen(first.taskId!); }}>{title}</button>
                  : <span className="act-subject">{title}</span>}</span>
                <span className="act-groupsub">
                  {single ? <><b className="act-who">{first.who}</b> {first.event.object_type === 'comment' ? t('verb.commented') : first.verb}{first.via && <Via name={first.via} />}</> : <>{t('changes', { n: list.length })}{people.length > 1 ? ` · ${t('people', { n: people.length })}` : ''}</>}
                  {surface === 'global' && <ProjectTag row={first} />}
                </span>
              </span>
              <time className="act-time">{clock(first.time, locale)}</time>
              {!single && <Icon name="caret" size="sm" className="act-caret" />}
            </summary>
            {!single && <ul className="act-steps">{list.map((row) => (
              <li key={row.event.id} className={`tone-${row.tone}`}>
                <span className="act-chip"><Icon name={row.icon} size="sm" /></span>
                <span className="act-text"><b className="act-who">{row.who}</b> {row.event.object_type === 'comment' ? t('verb.commented') : row.verb}{row.via && <Via name={row.via} />}{row.changes.length > 0 && <Changes row={row} t={t} />}{row.quote && <span className="act-inlinequote">“{row.quote}”</span>}</span>
                <time className="act-time">{clock(row.time, locale)}</time>
              </li>
            ))}</ul>}
            {single && (first.changes.length > 0 || first.quote) && <div className="act-steps solo"><Changes row={first} t={t} />{first.quote && <blockquote className="act-quote">{first.quote}</blockquote>}</div>}
          </details>
        );
      })}
    </section>
  ))}</div>;
}

const RENDER: Record<Design, (p: DesignProps) => JSX.Element> = { a: Journal, b: Compact, c: Cards, d: Grouped };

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
  /** The prototype's own bar (design and state switch). */
  proto?: boolean;
}

export function ActivityLog({ surface, scope, projectId, onOpen, active = true, proto = true }: ActivityLogProps) {
  const { locale } = useT();
  const t = useMemo(() => activityText(locale), [locale]);
  const snapshot = useStore((s) => s.snapshot);
  const [design, setDesign, forced, setForced] = useDesign();
  const [filters, setFilters] = useState<ActivityFilters>(NO_FILTERS);
  const people = useMemo(() => (projectId ? projectPeople(snapshot, projectId) : []), [snapshot, projectId]);
  const query = useMemo(() => queryFor(scope, filters), [scope, filters]);
  const log = useActivity(query, active, forced);
  const rows = useRows(log.events, t, locale);
  const Design = RENDER[design];
  const filtered = filters.kind !== 'all' || filters.person !== null || filters.period !== NO_FILTERS.period;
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
    <div className={`activitylog surface-${surface} design-${design}`} data-design={design}>
      {proto && (
        <div className="act-proto" role="group" aria-label={t('proto')}>
          <span className="act-protolabel">{t('proto')}</span>
          <div className="segmented small" aria-label={t('design')}>
            {DESIGNS.map((d) => <button key={d} aria-pressed={design === d} onClick={() => setDesign(d)}>{DESIGN_NAMES[d]}</button>)}
          </div>
          <select className="act-select" aria-label={t('state')} value={forced} onChange={(e) => setForced(e.target.value as ForcedState)}>
            {STATES.map((s) => <option key={s} value={s}>{t('state')} · {t(`state.${s}` as 'state.live')}</option>)}
          </select>
        </div>
      )}

      <div className="act-toolbar">
        <div className="act-kinds" role="group" aria-label={t('filters')}>
          {KIND_FILTERS.map((k) => (
            <button key={k} className="act-pill" aria-pressed={filters.kind === k} onClick={() => setFilters({ ...filters, kind: k })}>{t(`kind.${k}` as 'kind.all')}</button>
          ))}
        </div>
        <div className="act-selects">
          {showPeople && (
            <select className="act-select" aria-label={t('everyone')} value={filters.person ?? ''} onChange={(e) => setFilters({ ...filters, person: e.target.value || null })}>
              <option value="">{t('everyone')}</option>
              {personOptions.map((id) => <option key={id} value={id}>{id === snapshot.user?.id ? t('you') : assigneeName(snapshot, id, t('someone'))}</option>)}
            </select>
          )}
          <select className="act-select" aria-label={t('period.30d')} value={filters.period} onChange={(e) => setFilters({ ...filters, period: e.target.value as ActivityFilters['period'] })}>
            {PERIODS.map((p) => <option key={p} value={p}>{t(`period.${p}` as 'period.7d')}</option>)}
          </select>
        </div>
      </div>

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
          {filtered && <button className="btn sm" onClick={() => setFilters(NO_FILTERS)}>{t('clear')}</button>}
        </div>
      )}

      {rows.length > 0 && <InTask.Provider value={surface === 'task' ? t('thisTask') : null}><Design rows={rows} t={t} locale={locale} surface={surface} onOpen={onOpen} /></InTask.Provider>}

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
