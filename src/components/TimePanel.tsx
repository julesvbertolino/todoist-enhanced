import { useDataSnapshot } from '@/hooks/useDataSnapshot';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { HugeiconsIcon } from '@hugeicons/react';
import { DiceFaces01Icon, Timer01Icon } from '@hugeicons/core-free-icons';
import { COMPLETION_LINGER_MS } from './TaskRow';
import { useT } from '@/hooks/useT';
import { useData } from '@/hooks/useData';
import { useStore } from '@/store/store';
import { usePomodoro } from '@/store/pomodoro';
import { completionTick } from '@/store/tick';
import { rootItems } from '@/store/selectors';
import { effectiveEstimate, formatDuration, parseDurationInput } from '@/domain/estimates';
import {
  FIT_CHOICES, countedMinutes, drawOne, fitsIn, suggestDuration, type FitBucketKey,
} from '@/domain/fits';
import { displayTaskContent, toDisplayPriority, type Item } from '@/domain/types';
import { renderTitle } from '@/domain/markdown';
import type { TranslationKey } from '@/i18n';

interface TimePanelProps {
  /** The page's own tasks, after its Display filters: what "in this page" means. */
  pageItems: Item[];
  /** What the page is called, for the "In …" choice. */
  pageLabel: string;
  onOpen: (id: string) => void;
  /** Opens the estimate pass for exactly these tasks. */
  onUnestimated: (items: Item[]) => void;
}

const BUCKET_TITLE: Record<FitBucketKey, TranslationKey> = {
  overdue: 'time.overdue',
  today: 'time.today',
  tomorrow: 'time.tomorrow',
  week: 'time.week',
  nodate: 'time.nodate',
};

/**
 * "I have time": pick how long you have, see the tasks that fit (#159).
 *
 * The panel is the result and the page behind it is left as it was, which is
 * what lets it look everywhere and not only at the page it was opened from.
 * It is not modal: the pill that opened it can be clicked again to put it
 * away, and the page stays where it was. Nothing is written, and neither the
 * duration nor the scope is remembered past a reload.
 */
export function TimePanel({ pageItems, pageLabel, onOpen, onUnestimated }: TimePanelProps) {
  const { t, locale } = useT();
  const { items, childrenOf } = useData();
  const open = useStore((s) => s.sidePanel === 'time');
  const { minutes, scope, sort } = useStore((s) => s.timeFilter);
  const setTimeFilter = useStore((s) => s.setTimeFilter);
  const closeSidePanel = useStore((s) => s.closeSidePanel);
  const panelRef = useRef<HTMLElement>(null);

  /* Everywhere is every open task: the page's Display filters are about that
     page, and have no say in a question asked of all of them. */
  const pool = useMemo(
    () => (scope === 'page' ? pageItems : rootItems(items)),
    [scope, pageItems, items],
  );
  const result = useMemo(
    () => (minutes === null ? null : fitsIn(pool, minutes, childrenOf)),
    [pool, minutes, childrenOf],
  );

  /* One list, in the order the question is about: the shortest first, or the
     most important first, the other breaking a tie. Each row says when it is
     due, so nothing is hidden by sorting the days together. */
  const ordered = useMemo(() => {
    if (!result) return [];
    const time = (item: Item) => countedMinutes(item, childrenOf) ?? 0;
    const byTime = (a: Item, b: Item) => time(a) - time(b);
    const byPriority = (a: Item, b: Item) => b.priority - a.priority;
    const compare = sort === 'priority'
      ? (a: Item, b: Item) => byPriority(a, b) || byTime(a, b)
      : (a: Item, b: Item) => byTime(a, b) || byPriority(a, b);
    return result.buckets
      .flatMap((bucket) => bucket.items.map((item) => ({ item, when: bucket.key })))
      .sort((a, b) => compare(a.item, b.item));
  }, [result, sort, childrenOf]);

  /* PROTOTYPE (random pick): three layouts to compare, chosen with
     localStorage.ihtVariant = 'a' | 'b' | 'c'. 'a' lights one row of the list,
     'b' swaps the list for one card at a time, 'c' keeps the list and adds
     the card above it. */
  const variant = (typeof localStorage !== 'undefined' && localStorage.getItem('ihtVariant')) || 'a';
  const [drawnId, setDrawnId] = useState<string | null>(null);
  const [refusedIds, setRefusedIds] = useState<Set<string>>(() => new Set());
  const [pickMode, setPickMode] = useState(false);
  const [exhausted, setExhausted] = useState(false);
  const [sort6, setSort6] = useState<'short' | 'long' | 'priority'>('short');
  const drawn = ordered.find(({ item }) => item.id === drawnId)?.item ?? null;
  const draw = (skipCurrent: boolean, current: string | null = drawnId) => {
    const refusedNow = new Set(refusedIds);
    if (skipCurrent && current) refusedNow.add(current);
    const item = drawOne(ordered, refusedNow);
    setRefusedIds(refusedNow);
    setExhausted(item === null);
    setDrawnId(item?.id ?? null);
  };
  const startOver = () => {
    const item = drawOne(ordered, new Set());
    setRefusedIds(new Set());
    setExhausted(false);
    setDrawnId(item?.id ?? null);
  };
  /* A new question is a new draw: nothing turned down carries over. */
  useEffect(() => { setDrawnId(null); setRefusedIds(new Set()); setExhausted(false); }, [minutes, scope]);
  useEffect(() => {
    if (variant === 'b' && pickMode && !drawnId && !exhausted && ordered.length > 0) draw(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, pickMode, drawnId, exhausted, ordered.length]);
  useEffect(() => {
    if ((variant !== 'a' && localStorage.getItem('ihtLayout') !== '6') || !drawnId) return;
    panelRef.current?.querySelector(`[data-task-id="${drawnId}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [variant, drawnId]);

  /* The free field takes what the estimate field takes. It shows the value
     when that is not one of the choices, and is empty when a choice is it. */
  const isChoice = minutes !== null && (FIT_CHOICES as readonly number[]).includes(minutes);
  const [draft, setDraft] = useState('');
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    setDraft(minutes !== null && !isChoice ? formatDuration(minutes, locale) : '');
    setRefused(false);
  }, [minutes, isChoice, locale]);

  const commitDraft = () => {
    if (!draft.trim()) { setRefused(false); return; }
    const parsed = parseDurationInput(draft);
    if (parsed === null) { setRefused(true); return; }
    setTimeFilter({ minutes: parsed });
  };

  /* Escape puts the panel away. It is the same key that gives back a
     selection or the cursor, and those answer first (they stop the event); a
     dialog or a menu in front owns it. */
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('.overlay.open, .popover, .rowmenu, .bulkpop, .datepanel')) return;
      event.preventDefault();
      closeSidePanel('time');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closeSidePanel]);

  /* The keyboard comes in with it, on the first choice, and goes back to the
     pill that opened it when the panel is put away. The page makes way for it
     where there is room, which the stylesheet reads from this mark. */
  useEffect(() => {
    if (!open) return;
    const was = document.activeElement as HTMLElement | null;
    /* Only when it was asked for: the panel is drawn again by each page it
       follows you to, and moving the keyboard on every one of those would
       take it from whatever you had just clicked. */
    if (!was || was === document.body || was.closest('.timepill')) {
      panelRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
    }
    document.documentElement.dataset.sidepanel = 'time';
    return () => {
      delete document.documentElement.dataset.sidepanel;
      if (was && document.contains(was)) was.focus?.({ preventScroll: true });
    };
  }, [open]);

  /* Closing plays the entry backwards while the page widens back (#29): the
     panel stays drawn for the length of its exit. */
  const [leaving, setLeaving] = useState(false);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open) { wasOpen.current = true; setLeaving(false); return; }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    setLeaving(true);
    const timer = window.setTimeout(() => setLeaving(false), 320);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!open && !leaving) return null;

  const next = result && result.count === 0 ? suggestDuration(result.next) : null;

  /* PROTOTYPE (decluttering): five layouts of the same panel, chosen with
     localStorage.ihtLayout = '1'…'5'. Nothing else changes: same data, same
     rows, same actions. Without the key the panel is drawn as shipped. */
  const layout = (typeof localStorage !== 'undefined' && localStorage.getItem('ihtLayout')) || '';
  if (layout) {
    const dur = (value: number) => formatDuration(value, locale);
    const scopeLabel = scope === 'page' ? pageLabel : t('time.everywhere');
    const sortLabel = t(sort === 'duration' ? 'time.sortDuration' : 'time.sortPriority');
    const flipScope = () => setTimeFilter({ scope: scope === 'page' ? 'everywhere' : 'page' });
    const flipSort = () => setTimeFilter({ sort: sort === 'duration' ? 'priority' : 'duration' });
    const chips = (
      <div className="tl-chips" role="group" aria-label={t('time.durations')}>
        {FIT_CHOICES.map((choice, at) => (
          <button key={choice} aria-pressed={minutes === choice} className={`tl-chip${minutes === choice ? ' on' : ''}`}
            data-autofocus={at === 0 ? '' : undefined} onClick={() => setTimeFilter({ minutes: choice })}>
            {dur(choice)}
          </button>
        ))}
        <input className={`tl-chip tl-custom${!isChoice && minutes !== null ? ' on' : ''}${refused ? ' refused' : ''}`}
          value={draft} placeholder="…" aria-label={t('time.custom')} title={t('time.customPlaceholder')}
          onChange={(e) => { setDraft(e.target.value); setRefused(false); }} onBlur={commitDraft}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); commitDraft(); } }} />
      </div>
    );
    const rows = (compact: boolean) => ordered.length > 0 && (
      <div className={`timelist${compact ? ' tl-compact' : ''}`}>
        {ordered.map(({ item, when }) => <TimeRow key={item.id} item={item} when={when} onOpen={onOpen} />)}
      </div>
    );
    const empty = result === null || minutes === null
      ? <p className="tl-hint">{t('time.pick')}</p>
      : result.count === 0 ? (
        <p className="tl-hint">
          {t('time.nothing', { duration: dur(minutes) })}
          {next !== null && <> <button type="button" className="time-suggestion" onClick={() => setTimeFilter({ minutes: next })}>{t('time.tryNext', { duration: dur(next) })}</button></>}
        </p>
      ) : null;
    const foot = result && result.setAside.length > 0 && (
      <p className="tl-foot">
        {t('time.setAside', { count: result.setAside.length })}{' · '}
        <button className="btn sm linklike" onClick={() => onUnestimated(result.setAside)}>{t('time.estimateThem')}</button>
      </p>
    );
    const count = result && minutes !== null && result.count > 0
      ? t('time.summary', { count: result.count, duration: dur(minutes), total: dur(result.minutes) })
      : null;
    const close = (
      <button className="iconbtn" aria-label={t('common.close')} onClick={() => closeSidePanel('time')}><Icon name="close" /></button>
    );
    const [first, ...rest] = ordered;
    const SLIDER = [5, 10, 15, 20, 30, 45, 60, 90, 120];
    const at = minutes === null ? -1 : SLIDER.findIndex((value) => value >= minutes);

    let body: React.ReactNode = null;
    switch (layout) {
      /* 1. Chips: one row of durations, the two rarely touched settings
         folded into a single quiet line, rows on one line. */
      case '1': body = (
        <>
          <div className="tl-head">
            <h2><Icon name="clock" /> {t('time.title')}</h2>
            {close}
          </div>
          <div className="tl-body">
            {chips}
            <p className="tl-settings">
              <button type="button" onClick={flipScope}>{scopeLabel}</button>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={flipSort}>{sortLabel}</button>
              <Icon name="sliders" />
            </p>
            {count && <p className="tl-count">{count}</p>}
            {empty}
            {rows(true)}
            {foot}
          </div>
        </>
      ); break;

      /* 2. A sentence: the question and its answers read as one line, each
         blank a menu. No toggles, no track, no card. */
      case '2': body = (
        <>
          <div className="tl-head">
            <h2><Icon name="clock" /> {t('time.title')}</h2>
            {close}
          </div>
          <div className="tl-body">
            <p className="tl-sentence">
              {locale === 'fr' ? "J'ai" : 'I have'}{' '}
              <select className="tl-blank" aria-label={t('time.durations')} value={minutes ?? ''}
                onChange={(e) => setTimeFilter({ minutes: e.target.value ? Number(e.target.value) : null })}>
                <option value="" disabled>…</option>
                {[5, 10, 15, 20, 30, 45, 60, 90, 120].map((value) => <option key={value} value={value}>{dur(value)}</option>)}
              </select>
              {locale === 'fr' ? ', je cherche ' : ', looking '}
              <select className="tl-blank" aria-label={t('time.where')} value={scope}
                onChange={(e) => setTimeFilter({ scope: e.target.value as 'page' | 'everywhere' })}>
                <option value="page">{locale === 'fr' ? 'ici' : 'here'}</option>
                <option value="everywhere">{locale === 'fr' ? 'partout' : 'everywhere'}</option>
              </select>
              {locale === 'fr' ? ', ' : ', '}
              <select className="tl-blank" aria-label={t('time.sort')} value={sort}
                onChange={(e) => setTimeFilter({ sort: e.target.value as 'duration' | 'priority' })}>
                <option value="duration">{locale === 'fr' ? 'les plus courtes' : 'shortest'}</option>
                <option value="priority">{locale === 'fr' ? 'les plus importantes' : 'most important'}</option>
              </select>
              {locale === 'fr' ? " d'abord." : ' first.'}
            </p>
            {count && <p className="tl-count quiet">{count}</p>}
            {empty}
            {rows(false)}
            {foot}
          </div>
        </>
      ); break;

      /* 3. A dial: one big number and a slider, the result as a figure. */
      case '3': body = (
        <>
          <div className="tl-head">
            <h2><Icon name="clock" /> {t('time.title')}</h2>
            {close}
          </div>
          <div className="tl-body">
            <div className="tl-dial">
              <output className="tl-big">{minutes === null ? '—' : dur(minutes)}</output>
              <input type="range" min={0} max={SLIDER.length - 1} step={1} value={at < 0 ? 3 : at}
                aria-label={t('time.durations')} data-autofocus=""
                onChange={(e) => setTimeFilter({ minutes: SLIDER[Number(e.target.value)] ?? null })} />
              <div className="tl-ticks" aria-hidden="true"><span>5 min</span><span>30 min</span><span>2 h</span></div>
            </div>
            {result && minutes !== null && result.count > 0 && (
              <div className="tl-figure">
                <b>{result.count}</b><span>{locale === 'fr' ? 'tâches' : 'tasks'} · {dur(result.minutes)}</span>
                <span className="tl-links">
                  <button type="button" onClick={flipScope}>{scopeLabel}</button>
                  <button type="button" onClick={flipSort}>{sortLabel}</button>
                </span>
              </div>
            )}
            {empty}
            {rows(false)}
            {foot}
          </div>
        </>
      ); break;

      /* 4. Controls at the bottom, within reach of a thumb: the results take
         the panel, the question is asked where the hand is. */
      case '4': body = (
        <>
          <div className="tl-head">
            <h2><Icon name="clock" /> {t('time.title')}{result && minutes !== null && <span className="tl-badge">{result.count}</span>}</h2>
            {close}
          </div>
          <div className="tl-body">
            {empty}
            {rows(false)}
            {foot}
          </div>
          <div className="tl-dock">
            {chips}
            <div className="tl-dockrow">
              <div className="timescope" role="group" aria-label={t('time.where')}>
                {(['page', 'everywhere'] as const).map((choice) => (
                  <button key={choice} aria-pressed={scope === choice} className={scope === choice ? 'on' : undefined} onClick={() => setTimeFilter({ scope: choice })}>
                    {choice === 'page' ? (locale === 'fr' ? 'Ici' : 'Here') : t('time.everywhere')}
                  </button>
                ))}
              </div>
              <button type="button" className="tl-sortbtn" onClick={flipSort}><Icon name="sort" /> {sortLabel}</button>
            </div>
          </div>
        </>
      ); break;

      /* 6. The hybrid asked for after review: a grey navigation block on top
         (presets, slider, this page / everywhere, sort), the count with a
         quiet "Surprise me" beside it, and the list scrolling beneath. */
      case '6': {
        const fr = locale === 'fr';
        const time = (item: Item) => countedMinutes(item, childrenOf) ?? 0;
        const list6 = [...ordered].sort((a, b) => (
          sort6 === 'priority' ? b.item.priority - a.item.priority || time(a.item) - time(b.item)
            : sort6 === 'long' ? time(b.item) - time(a.item) || b.item.priority - a.item.priority
              : time(a.item) - time(b.item) || b.item.priority - a.item.priority));
        const sortText = { short: fr ? 'Plus court d’abord' : 'Shortest first', long: fr ? 'Plus long d’abord' : 'Longest first', priority: fr ? 'Priorité d’abord' : 'Priority first' }[sort6];
        const nextSort = { short: 'long', long: 'priority', priority: 'short' }[sort6] as 'short' | 'long' | 'priority';
        body = (
          <>
            <div className="tl-head">
              <h2><Icon name="clock" /> {t('time.title')}</h2>
              {close}
            </div>
            <div className="tl-nav">
              {chips}
              <div className="tl-slide">
                <input type="range" min={0} max={SLIDER.length - 1} step={1} value={at < 0 ? Math.max(0, SLIDER.findIndex((v) => v >= 30)) : at}
                  aria-label={t('time.durations')} onChange={(e) => setTimeFilter({ minutes: SLIDER[Number(e.target.value)] ?? null })} />
                <output>{minutes === null ? '—' : dur(minutes)}</output>
              </div>
              <div className="tl-navrow">
                <div className="timescope" role="group" aria-label={t('time.where')}>
                  {(['page', 'everywhere'] as const).map((choice) => (
                    <button key={choice} aria-pressed={scope === choice} className={scope === choice ? 'on' : undefined} onClick={() => setTimeFilter({ scope: choice })}>
                      {choice === 'page' ? (fr ? 'Cette page' : 'This page') : t('time.everywhere')}
                    </button>
                  ))}
                </div>
                <button type="button" className="tl-sortbtn" onClick={() => setSort6(nextSort)} title={t('time.sort')}>
                  <Icon name="sort" /> {sortText}
                </button>
              </div>
            </div>
            <div className="tl-body">
              {result && minutes !== null && result.count > 0 && (
                <div className="tl-countline">
                  <span className="tl-count flat">
                    {fr ? `${result.count} tâche${result.count > 1 ? 's' : ''}` : `${result.count} task${result.count > 1 ? 's' : ''}`} · {dur(result.minutes)}
                  </span>
                  <button type="button" className="tl-ghost" onClick={() => draw(drawnId !== null)}>
                    <HugeiconsIcon icon={DiceFaces01Icon} size={14} strokeWidth={1.7} aria-hidden="true" />
                    {drawnId ? t('time.another') : t('time.surprise')}
                  </button>
                </div>
              )}
              {empty}
              {list6.length > 0 && (
                <div className="timelist">
                  {list6.map(({ item, when }) => <TimeRow key={item.id} item={item} when={when} onOpen={onOpen} drawn={item.id === drawnId} />)}
                </div>
              )}
              {foot}
            </div>
          </>
        ); break;
      }

      /* 5. One answer: the best fit as a card, the rest folded away. The
         settings live behind one button. */
      default: body = (
        <>
          <div className="tl-head">
            <h2><Icon name="clock" /> {t('time.title')}</h2>
            <span className="tl-headtools">
              <button className="iconbtn" aria-label={t('time.sort')} title={`${scopeLabel} · ${sortLabel}`} onClick={flipScope}><Icon name="sliders" /></button>
              {close}
            </span>
          </div>
          <div className="tl-body">
            {chips}
            {empty}
            {first && (
              <DrawCard item={exhausted ? null : drawn ?? first.item} when={(drawn ? ordered.find(({ item }) => item.id === drawn.id)?.when : first.when) ?? 'today'}
                seen={refusedIds.size + 1} total={ordered.length} exhausted={exhausted}
                onOpen={onOpen} onAnother={() => draw(true, drawnId ?? first.item.id)} onStartOver={startOver} />
            )}
            {rest.length > 0 && (
              <details className="tl-more">
                <summary>{locale === 'fr' ? `Voir les ${ordered.length} tâches` : `See all ${ordered.length} tasks`}</summary>
                {rows(true)}
              </details>
            )}
            {foot}
          </div>
        </>
      );
    }
    return createPortal(
      <aside className={`timepanel tl tl-${layout}${open ? '' : ' leaving'}`} ref={panelRef} aria-label={t('time.title')}>
        {body}
      </aside>,
      document.body,
    );
  }

  return createPortal(
    <aside
      className={`timepanel${open ? '' : ' leaving'}`}
      ref={panelRef}
      aria-label={t('time.title')}
    >
      <div className="timehead">
        <h2><Icon name="clock" /> {t('time.title')}</h2>
        <button className="iconbtn" aria-label={t('common.close')} onClick={() => closeSidePanel('time')}>
          <Icon name="close" />
        </button>
      </div>

      <div className="timebody">
        <div className="timecard">
        <p className="timelabel" id="time-question">{t('time.question')}</p>
        <div className="timechoices" role="group" aria-labelledby="time-question">
          {FIT_CHOICES.map((choice, at) => (
            <button
              key={choice}
              aria-pressed={minutes === choice}
              className={`timechoice${minutes === choice ? ' on' : ''}`}
              data-autofocus={at === 0 ? '' : undefined}
              onClick={() => setTimeFilter({ minutes: choice })}
            >
              {formatDuration(choice, locale)}
            </button>
          ))}
          <input
            className={`timecustom${!isChoice && minutes !== null ? ' on' : ''}${refused ? ' refused' : ''}`}
            value={draft}
            placeholder={t('time.customPlaceholder')}
            aria-label={t('time.custom')}
            aria-invalid={refused || undefined}
            inputMode="text"
            onChange={(e) => { setDraft(e.target.value); setRefused(false); }}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') { e.preventDefault(); commitDraft(); }
              if (e.key === 'Escape') {
                setDraft(minutes !== null && !isChoice ? formatDuration(minutes, locale) : '');
                setRefused(false);
                e.currentTarget.blur();
              }
            }}
          />
        </div>

        <div className="timeoptions">
          <div className="timescope" role="group" aria-label={t('time.where')}>
            {(['page', 'everywhere'] as const).map((choice) => (
              <button
                key={choice}
                aria-pressed={scope === choice}
                className={scope === choice ? 'on' : undefined}
                onClick={() => setTimeFilter({ scope: choice })}
              >
                {choice === 'page' ? t('time.inPage', { page: pageLabel }) : t('time.everywhere')}
              </button>
            ))}
          </div>
          {variant === 'b' && (
            <div className="timescope" role="group" aria-label={t('time.modeList')}>
              {([false, true] as const).map((choice) => (
                <button key={String(choice)} aria-pressed={pickMode === choice} className={pickMode === choice ? 'on' : undefined} onClick={() => setPickMode(choice)}>
                  {t(choice ? 'time.modePick' : 'time.modeList')}
                </button>
              ))}
            </div>
          )}
          <div className="timescope" role="group" aria-label={t('time.sort')}>
            {(['duration', 'priority'] as const).map((choice) => (
              <button
                key={choice}
                aria-pressed={sort === choice}
                className={sort === choice ? 'on' : undefined}
                onClick={() => setTimeFilter({ sort: choice })}
              >
                {t(choice === 'duration' ? 'time.sortDuration' : 'time.sortPriority')}
              </button>
            ))}
          </div>
        </div>

        </div>

        {result === null || minutes === null ? (
          <p className="timehint">{t('time.pick')}</p>
        ) : (
          <>
            {result.count > 0 && (
              <p className="timesummary" aria-live="polite">
                {t('time.summary', {
                  count: result.count,
                  duration: formatDuration(minutes, locale),
                  total: formatDuration(result.minutes, locale),
                })}
              </p>
            )}

            {ordered.length > 0 && variant !== 'b' && (
              <button type="button" className={`timesurprise${variant === 'c' ? ' wide' : ''}`} onClick={() => draw(variant === 'a' ? false : true)}>
                <HugeiconsIcon icon={DiceFaces01Icon} size={18} strokeWidth={1.7} aria-hidden="true" />
                {drawnId && variant === 'a' ? t('time.another') : t('time.surprise')}
              </button>
            )}

            {variant !== 'a' && ordered.length > 0 && (variant === 'c' || pickMode) && (drawn || exhausted) && (
              <DrawCard
                item={drawn}
                when={ordered.find(({ item }) => item.id === drawn?.id)?.when ?? 'today'}
                seen={refusedIds.size + (drawn ? 1 : 0)}
                total={ordered.length}
                exhausted={exhausted}
                onOpen={onOpen}
                onAnother={() => draw(true)}
                onStartOver={startOver}
              />
            )}

            {ordered.length > 0 && (variant === 'a' || (variant === 'c') || (variant === 'b' && !pickMode)) && (
              <div className="timelist">
                {variant === 'c' && drawn && <p className="timelabel">{t('time.thenAll')}</p>}
                {ordered.map(({ item, when }) => (
                  <TimeRow key={item.id} item={item} when={when} onOpen={onOpen} drawn={variant === 'a' && item.id === drawnId} />
                ))}
              </div>
            )}

            {result.count === 0 && (
              <p className="timenothing">
                {t('time.nothing', { duration: formatDuration(minutes, locale) })}
                {next !== null && <> <button type="button" className="time-suggestion" onClick={() => setTimeFilter({ minutes: next })}>{t('time.tryNext', { duration: formatDuration(next, locale) })}</button></>}
              </p>
            )}

            {result.setAside.length > 0 && (
              <p className="timefoot">
                {t('time.setAside', { count: result.setAside.length })}
                {' · '}
                <button className="btn sm linklike" onClick={() => onUnestimated(result.setAside)}>
                  {t('time.estimateThem')}
                </button>
              </p>
            )}
          </>
        )}
      </div>
    </aside>,
    document.body,
  );
}

/**
 * A result: a compact row, small enough for a narrow column.
 *
 * The checkbox, the title, where it lives as a second line and its time on the
 * right. It is a row like any other for what matters: ticking it, opening it,
 * picking it with Cmd or Shift, and walking the list with the arrow keys all
 * work, because the keyboard finds rows by `data-task-id` and this one has it.
 */
function TimeRow({ item, when, onOpen, drawn = false }: { item: Item; when: FitBucketKey; onOpen: (id: string) => void; drawn?: boolean }) {
  const { t, locale } = useT();
  const { childrenOf } = useData();
  const snapshot = useDataSnapshot();
  const toggleTask = useStore((s) => s.toggleTask);
  const picked = useStore((s) => s.selection.includes(item.id));
  const toggleSelection = useStore((s) => s.toggleSelection);
  const selectionAnchor = useStore((s) => s.selectionAnchor);
  const setSelectionAnchor = useStore((s) => s.setSelectionAnchor);
  const selectRange = useStore((s) => s.selectRange);
  const [settling, setSettling] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  /* The same pause a ticked row has anywhere else: the box fills, and the
     task leaves a moment later, so a wrong click is not simply a vanished row. */
  const complete = () => {
    if (settling) return;
    completionTick(item);
    setSettling(true);
    timer.current = setTimeout(() => { void toggleTask(item.id); }, COMPLETION_LINGER_MS);
  };

  const counted = countedMinutes(item, childrenOf);
  /* An estimate worked out rather than written on the task is starred, as it
     is in the list: a sum of subtasks, or a quick tag counted as five. */
  const assumed = effectiveEstimate(item, childrenOf).minutes === null;
  const computed = effectiveEstimate(item, childrenOf).computed;
  const project = snapshot.projects[item.project_id];
  const section = item.section_id ? snapshot.sections[item.section_id] : undefined;
  const where = [t(BUCKET_TITLE[when]), [project?.name, section?.name].filter(Boolean).join(' / ')]
    .filter(Boolean).join(' · ');

  const pickRange = (additive: boolean) => {
    const ids = [...new Set(
      [...document.querySelectorAll<HTMLElement>('.timepanel [data-task-id]')]
        .map((row) => row.dataset.taskId)
        .filter((id): id is string => Boolean(id)),
    )];
    const from = selectionAnchor ? ids.indexOf(selectionAnchor) : -1;
    const to = ids.indexOf(item.id);
    if (from < 0 || to < 0) { selectRange([item.id], additive); return; }
    const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
    selectRange(to < from ? [...range].reverse() : range, additive);
  };

  return (
    <div
      className={`timerow${settling ? ' done settling' : ''}${picked ? ' picked' : ''}${drawn ? ' drawn' : ''}`}
      role="button"
      tabIndex={-1}
      data-task-id={item.id}
      aria-selected={picked || undefined}
      onMouseDown={(e) => { if (e.shiftKey || e.metaKey || e.ctrlKey) e.preventDefault(); }}
      onClick={(e) => {
        if ((e.target as Element).closest('a[href]')) return;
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
        setSelectionAnchor(item.id);
        onOpen(item.id);
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (e.shiftKey) { pickRange(e.metaKey || e.ctrlKey); return; }
          if (e.metaKey || e.ctrlKey) { toggleSelection(item.id); return; }
          setSelectionAnchor(item.id);
          onOpen(item.id);
        }
      }}
    >
      <span
        className={`check p${toDisplayPriority(item.priority)}`}
        role="checkbox"
        aria-checked={settling}
        aria-label={t('task.complete')}
        tabIndex={-1}
        onClick={(e) => { e.stopPropagation(); complete(); }}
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
      <span className="timemain">
        <span
          className="ttitle"
          dangerouslySetInnerHTML={{ __html: renderTitle(displayTaskContent(item)) }}
        />
        {where && <span className="timewhere">{where}</span>}
      </span>
      {counted !== null && (
        <span
          className="timeest"
          title={assumed ? t('time.assumed') : computed ? t('task.computedEstimate') : undefined}
        >
          {formatDuration(counted, locale)}
          {(assumed || computed) && '*'}
        </span>
      )}
      <button type="button" className="time-focus" aria-label={`${t('pomodoro.startTask')}: ${displayTaskContent(item)}`} title={t('pomodoro.startTask')} onClick={(event) => { event.stopPropagation(); usePomodoro.getState().start(item.id, false); }}>
        <HugeiconsIcon icon={Timer01Icon} size={16} strokeWidth={1.7} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * PROTOTYPE: the drawn task as one card. Open it to read it, start a focus
 * session on it, tick it, or turn it down for another. Turned-down tasks are
 * not drawn again until the question changes or you start over.
 */
function DrawCard({ item, when, seen, total, exhausted, onOpen, onAnother, onStartOver }: {
  item: Item | null; when: FitBucketKey; seen: number; total: number; exhausted: boolean;
  onOpen: (id: string) => void; onAnother: () => void; onStartOver: () => void;
}) {
  const { t, locale } = useT();
  const { childrenOf } = useData();
  const snapshot = useDataSnapshot();
  const toggleTask = useStore((s) => s.toggleTask);
  if (!item) {
    return (
      <div className="drawcard empty" aria-live="polite">
        <p>{t('time.allSeen', { count: total })}</p>
        <button type="button" className="btn sm" onClick={onStartOver}>{t('time.startOver')}</button>
      </div>
    );
  }
  const counted = countedMinutes(item, childrenOf);
  const project = snapshot.projects[item.project_id];
  const where = [t(BUCKET_TITLE[when]), project?.name].filter(Boolean).join(' · ');
  void exhausted;
  return (
    <div className="drawcard" aria-live="polite">
      <p className="drawmeta">{t('time.drawn', { seen, total })}</p>
      <button type="button" className="drawtitle" onClick={() => onOpen(item.id)}>
        <span className={`check p${toDisplayPriority(item.priority)}`} aria-hidden="true" />
        <span dangerouslySetInnerHTML={{ __html: renderTitle(displayTaskContent(item)) }} />
      </button>
      <p className="drawwhere">{where}{counted !== null && <> · <b>{formatDuration(counted, locale)}</b></>}</p>
      <div className="drawactions">
        <button type="button" className="btn primary" onClick={() => usePomodoro.getState().start(item.id, false)}>
          <HugeiconsIcon icon={Timer01Icon} size={16} strokeWidth={1.7} aria-hidden="true" /> {t('time.start')}
        </button>
        <button type="button" className="btn" onClick={() => { void toggleTask(item.id); }}>
          <Icon name="check" /> {t('time.done')}
        </button>
        <button type="button" className="btn" onClick={onAnother}>
          <HugeiconsIcon icon={DiceFaces01Icon} size={16} strokeWidth={1.7} aria-hidden="true" /> {t('time.another')}
        </button>
      </div>
    </div>
  );
}
