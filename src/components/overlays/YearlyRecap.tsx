import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { fetchCompleted, readSteps } from '@/api/completed';
import { cachedRecap, forgetRecap, keepRecap } from './recap/readCache';
import { request } from '@/api/client';
import { buildDemoCompleted } from '@/demo/demoData';
import { firstName } from '@/domain/karma';
import { avatarUrl } from '@/domain/colors';
import { accountStart, comparisonStart, periodBounds, periodKey, previousPeriod, quarterComparisonStart, sameDateIn } from '@/domain/wrapped';
import { fetchWorkspaceArchive } from '@/api/workspaces';
import type { CompletedItem, Project } from '@/domain/types';
import type { TranslationKey } from '@/i18n';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { SITE_URL } from '@/app-info';
import { Icon } from '../Icon';
import { Overlay } from './Overlay';
import { RecapStage } from './recap/RecapStage';
import { buildStory } from './recap/story';
import { buildRecapView, roughPerDay, type Productivity } from './recap/view';
import { canvasBlob, drawShareImage } from './recap/exportImage';
import { currentAccent, inkOn } from './recap/ink';

type History = { current: CompletedItem[]; previous: CompletedItem[] | null; productivity: Productivity | null; archivedProjects: Record<string, Project> | null };
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Resolves after `ms`, or at once when the recap is closed. */
const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  if (signal.aborted) { resolve(); return; }
  const timer = setTimeout(resolve, reducedMotion() ? 0 : ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
});

/** Eases toward the real figure without ever passing it. */
function useEased(target: number): number {
  const [shown, setShown] = useState(0);
  const at = useRef(0);
  useEffect(() => {
    if (reducedMotion() || target === 0) { at.current = target; setShown(target); return; }
    let frame = 0;
    const tick = () => {
      at.current += (target - at.current) * .16;
      if (Math.abs(target - at.current) < .002) at.current = target;
      setShown(at.current);
      if (at.current !== target) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return Math.min(shown, target);
}

function usePhone(): boolean {
  const query = '(max-width: 700px)';
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const change = () => setPhone(list.matches);
    list.addEventListener('change', change);
    return () => list.removeEventListener('change', change);
  }, []);
  return phone;
}

/** Read on explicit request, never just because the dashboard rendered. */
export function YearlyRecap({ year, quarter = null, onClose }: { year: number; quarter?: number | null; onClose: () => void }) {
  const { locale, t } = useT();
  const fr = locale === 'fr';
  const label = (en: string, french: string) => fr ? french : en;
  const demo = useStore((s) => s.demo);
  const snapshot = useStore((s) => s.snapshot);
  const accountId = snapshot.user?.id;
  const phone = usePhone();
  const [now] = useState(() => new Date());
  const partial = quarter === null && year === now.getFullYear();
  /* Where the comparison starts in the year before: 1 January, or the day the account was created then. Null: nothing fair to compare with, and nothing is read for it. */
  const compareFrom = quarter === null
    ? comparisonStart(year, accountStart(snapshot.user), partial ? now : null)
    : quarterComparisonStart({ year, quarter }, accountStart(snapshot.user));
  const compareKey = compareFrom?.getTime() ?? null;
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState(false);
  /** Why the year before could not be read, so the missing comparison is explained and not silent. */
  const [previousError, setPreviousError] = useState<string | null>(null);
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const [attempt, setAttempt] = useState(0);
  const [slide, setSlide] = useState(0);
  // Loading: the real share of the reading, and how many chapters have been checked since.
  const [readShare, setReadShare] = useState(0);
  const [checked, setChecked] = useState(0);
  const [reading, setReading] = useState(true);
  const [shareState, setShareState] = useState<'idle' | 'saved' | 'copied' | 'error'>('idle');
  const ink = useMemo(() => inkOn(currentAccent()), []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    if (!demo && !accountId) { setHistory(null); setError(true); return () => controller.abort(); }
    // Opened again a moment after being closed: what was read is still good, nothing is sent.
    const period = { year, quarter };
    const earlier = previousPeriod(period);
    const cacheKey = `${demo ? 'demo' : accountId}:${periodKey(period)}:${partial ? 'running' : 'whole'}`;
    if (attempt > 0) forgetRecap();
    const kept = cachedRecap<{ history: History; previousError: string | null }>(cacheKey);
    if (kept) {
      setError(false); setPreviousError(kept.previousError); setHistory(kept.history); setReading(false); setReadShare(1); setChecked(5); setSlide(0);
      return () => controller.abort();
    }
    setError(false); setPreviousError(null); setHistory(null); setReading(true); setReadShare(0); setChecked(0); setSlide(0);
    const [since, end] = periodBounds(period);
    const until = partial ? now : end;
    const previousEnd = periodBounds(earlier)[1];
    // Only the dates the comparison uses: from the day the account was created, when that was in the year before.
    const previousSince = compareKey === null ? previousEnd : new Date(compareKey);
    const previousUntil = partial ? sameDateIn(year - 1, now) : previousEnd;
    /* The demo's history is one set of dates: moved into the period asked for. */
    const options = { recurring: true, requireRecurring: true } as const;
    // The size of the whole reading is known up front: both periods, window by window.
    const stepsNow = demo ? 0 : readSteps(since, until, options);
    const stepsBefore = demo || compareKey === null ? 0 : readSteps(previousSince, previousUntil, options);
    const total = Math.max(1, stepsNow + stepsBefore);
    let doneNow = 0;
    let doneBefore = 0;
    const share = () => setReadShare(demo ? 1 : Math.min(1, (doneNow + doneBefore) / total));
    const read = async (from: Date, to: Date, which: 'now' | 'before') => {
      if (demo) {
        return buildDemoCompleted(localeRef.current).map((item) => {
          const at = new Date(item.completed_at);
          if (quarter === null) at.setFullYear(from.getFullYear());
          else at.setFullYear(from.getFullYear(), from.getMonth() + at.getMonth() % 3, Math.min(at.getDate(), 28));
          return { ...item, completed_at: at.toISOString() };
        });
      }
      return fetchCompleted(from, to, signal, {}, { ...options, onProgress: (done) => { if (which === 'now') doneNow = done; else doneBefore = done; share(); } });
    };
    /* A project archived since is not in the snapshot. Its name is read once,
       only when a completion of the year is in a project the snapshot does
       not have, and its absence only costs the name, never the recap. */
    const archivedNames = async (items: CompletedItem[]): Promise<Record<string, Project> | null> => {
      const known = useStore.getState().snapshot.projects;
      if (demo || items.every((item) => known[item.project_id])) return null;
      const archived = await fetchWorkspaceArchive('personal', signal).catch(() => null);
      return archived ? Object.fromEntries(archived.map((project) => [project.id, project])) : null;
    };
    const stats = demo ? Promise.resolve(null) : request<Productivity>('/tasks/completed/stats', { signal }).catch(() => null);
    void (async () => {
      try {
        const current = await read(since, until, 'now');
        if (signal.aborted) return;
        const archivedProjects = archivedNames(current);
        let previous: CompletedItem[] | null = null;
        let previousFailure: string | null = null;
        if (current.length && compareKey !== null) {
          try { previous = await read(previousSince, previousUntil, 'before'); } catch (cause) { if (signal.aborted) return; /* The comparison is optional, but its absence is told. */ previousFailure = cause instanceof Error ? cause.message : String(cause); setPreviousError(previousFailure); }
        }
        doneNow = stepsNow; doneBefore = stepsBefore; share();
        if (signal.aborted) return;
        setReading(false);
        // What comes from the tasks just read is ready at once: check it off one chapter at a time.
        for (const n of [1, 2, 3]) { await pause(140, signal); if (signal.aborted) return; setChecked(n); }
        const productivity = await stats;
        if (signal.aborted) return;
        await pause(140, signal); if (signal.aborted) return; setChecked(4);
        await pause(140, signal); if (signal.aborted) return; setChecked(5);
        await pause(350, signal);
        if (signal.aborted) return;
        const done = { current, previous, productivity, archivedProjects: await archivedProjects };
        if (signal.aborted) return;
        // A failed comparison is not kept: opening the recap again tries it again.
        if (previousFailure === null) keepRecap(cacheKey, { history: done, previousError: null });
        setHistory(done);
      } catch {
        if (!signal.aborted) setError(true);
      }
    })();
    return () => controller.abort();
  }, [year, quarter, partial, now, demo, accountId, attempt, compareKey]);

  const built = useMemo(() => history ? buildRecapView({
    current: history.current, previous: history.previous, snapshot, personId: demo ? undefined : accountId, year, quarter,
    through: partial ? now : null, productivity: history.productivity, archivedProjects: history.archivedProjects,
    rankName: (key) => t(`karma.${key}` as TranslationKey),
    user: { first: firstName(snapshot.user?.full_name), avatar: avatarUrl(snapshot.user) },
    site: SITE_URL.replace('https://', ''),
  }) : null, [history, snapshot, demo, accountId, year, quarter, partial, now, t]);
  const slides = useMemo(() => built && built.view.total > 0 ? buildStory(built.view, { fr, portrait: phone }) : [], [built, fr, phone]);
  const current = slides[Math.min(slide, Math.max(0, slides.length - 1))];
  const last = slides.length > 0 && slide >= slides.length - 1;
  const footerRef = useRef<HTMLElement>(null);
  const next = useCallback(() => setSlide((n) => Math.min(n + 1, Math.max(0, slides.length - 1))), [slides.length]);
  const previous = useCallback(() => setSlide((n) => Math.max(0, n - 1)), []);
  useEffect(() => {
    if (!slides.length) return;
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); previous(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [slides.length, next, previous]);

  useEffect(() => {
    // The Next button disappears on the last slide: keep the keyboard where it was by moving to the share actions.
    if (last && (document.activeElement === document.body || !document.activeElement)) footerRef.current?.querySelector<HTMLElement>('button')?.focus();
  }, [last]);

  const shareImage = async (action: 'save' | 'copy') => {
    if (!built) return;
    setShareState('idle');
    try {
      const canvas = await drawShareImage(built.view, fr);
      const blob = canvas ? await canvasBlob(canvas) : null;
      if (!blob) throw new Error('no image');
      if (action === 'copy') {
        if (!navigator.clipboard || typeof ClipboardItem === 'undefined') throw new Error('no clipboard');
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setShareState('copied');
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `todoist-${year}.png`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setShareState('saved');
      }
    } catch { setShareState('error'); }
  };

  /**
   * On a phone the system share sheet takes the picture and the text together, X included.
   * On a computer a link cannot carry a picture: it is copied first, then the composer opens
   * with the text, and only needs pasting.
   */
  const shareOnX = async () => {
    if (!built) return;
    const { total, site, weekdayAverages, elapsedDays } = built.view;
    const locale = fr ? 'fr-FR' : 'en-GB';
    const count = new Intl.NumberFormat(locale).format(total);
    // "Around 3 a day", not 2.9: a figure people would say out loud.
    const perDayText = roughPerDay(total, elapsedDays, locale);
    const busiest = weekdayAverages.indexOf(Math.max(...weekdayAverages));
    const weekdayName = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(new Date(2024, 0, 1 + busiest));
    const text = fr
      ? `En ${year}, j’ai accompli ${count} tâches dans @todoist (${perDayText} par jour) et mon jour le plus productif est le ${weekdayName}\n\n${site} (@julesvbertolino)`
      : `My ${year} in @Todoist was ${count} tasks completed (around ${perDayText} a day) and ${weekdayName} is my busiest day of the week\n\n${site} (@julesvbertolino)`;
    if (window.matchMedia('(pointer: coarse)').matches && typeof navigator.canShare === 'function') {
      try {
        const canvas = await drawShareImage(built.view, fr);
        const blob = canvas ? await canvasBlob(canvas) : null;
        const file = blob ? new File([blob], `todoist-${year}.png`, { type: 'image/png' }) : null;
        if (file && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return; }
      } catch (cause) { if (cause instanceof DOMException && cause.name === 'AbortError') return; }
    }
    await shareImage('copy');
    window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const chapters = [
    quarter === null ? label('Your tasks of the year', 'Vos tâches de l’année') : label('Your tasks of the quarter', 'Vos tâches du trimestre'),
    label('Your standout days', 'Vos jours forts'), label('Your peak hour', 'Votre heure de pointe'),
    label('Your projects', 'Vos projets'), quarter === null ? label('Your karma', 'Votre karma') : label('Your consistency', 'Votre régularité'),
    quarter === null ? label('Your share image', 'Votre image à partager') : label('Your finishing touches', 'Les derniers détails'),
  ];
  const eased = useEased(readShare);
  const percent = Math.floor(eased * 100);
  const loading = !history && !error;
  const doneChapter = (i: number) => i === 0 ? !reading && eased >= .995 : checked >= i;
  const activeChapter = chapters.findIndex((_, i) => !doneChapter(i));
  const cover = !!current?.wash;
  const style = { '--on-accent': ink, '--cover-button-text': ink === '#fff' ? 'color-mix(in srgb, var(--accent) 62%, #000)' : 'var(--accent)' } as CSSProperties;

  return <Overlay open onClose={onClose} label={quarter === null ? label('Yearly recap', 'Récap annuel') : label('Quarterly recap', 'Récap trimestriel')} size="full">
    <div className="yearly-recap" data-cover={cover || undefined} data-phone={phone || undefined} style={style}>
      <div className="yearly-cover" aria-hidden="true" />
      <button className="iconbtn yearly-close" aria-label={t('common.close')} title={t('common.close')} onClick={onClose}><Icon name="close" /></button>
      {loading && <div className="yearly-loading" role="status" aria-live="polite">
        <div className="yearly-loading-panel">
          <h2>{label('Preparing your recap', 'Préparation de votre récap')}</h2>
          <div className="yearly-loading-bar" role="progressbar" aria-label={chapters[0]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><i style={{ transform: `scaleX(${eased})` }} /></div>
          <ol className="yearly-loading-chapters">{chapters.map((text, i) => {
            const state = doneChapter(i) ? 'done' : i === activeChapter ? 'active' : '';
            return <li key={text} className={state}><i aria-hidden="true">{state === 'done' && <svg viewBox="0 0 10 10"><path d="M2 5.2l2 2 4-4.4" /></svg>}</i><span>{text}</span>{i === 0 && state === 'active' && <b className="yearly-loading-percent">{fr ? `${percent} %` : `${percent}%`}</b>}</li>;
          })}</ol>
          <button className="yearly-loading-cancel" onClick={onClose}>{t('common.cancel')}</button>
        </div>
      </div>}
      {error && <div className="yearly-empty" role="alert"><h2>{label('Your recap could not be loaded', 'Impossible de charger votre récap')}</h2><p>{label('Todoist did not provide the complete history. Please try again later.', 'Todoist n’a pas fourni l’historique complet. Réessayez plus tard.')}</p><button className="btn primary" onClick={() => setAttempt((n) => n + 1)}>{label('Retry', 'Réessayer')}</button></div>}
      {history && built && !slides.length && <div className="yearly-empty"><h2>{label('No completed tasks found', 'Aucune tâche terminée trouvée')}</h2><p>{label('There is no recap to show for this period.', 'Il n’y a pas de récap à afficher pour cette période.')}</p></div>}
      {current && <>
        <div className="yearly-progress" aria-hidden="true">{slides.map((s, i) => <span key={s.id} className={i <= slide ? 'active' : ''} />)}</div>
        <div className="yearly-viewport">
          <div className="yearly-stage"><RecapStage html={current.html} wash={current.wash} locale={(fr ? 'fr-FR' : 'en-GB')} playKey={current.id} /></div>
        </div>
        <p className="yearly-sr-only" role="status" aria-live="polite">{current.summary}</p>
        {(built?.excluded ?? 0) > 0 && <p className="yearly-recap-notice" role="status">{fr ? `${built!.excluded} ${built!.excluded > 1 ? 'tâches ont été exclues' : 'tâche a été exclue'} : Todoist ne précise pas qui les a terminées.` : `${built!.excluded} ${built!.excluded === 1 ? 'task was' : 'tasks were'} excluded because Todoist did not identify who completed them.`}</p>}
        {previousError && <p className="yearly-recap-notice" role="status" title={previousError}>{fr ? `La comparaison n’a pas pu être chargée. Rouvrez le récap pour réessayer.` : `The comparison could not be loaded. Open the recap again to retry.`}</p>}
        {slide > 0 && <button className="yearly-arrow yearly-arrow-prev" aria-label={label('Previous', 'Précédent')} onClick={previous}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" /></svg></button>}
        {!last && <button className="yearly-arrow yearly-arrow-next" aria-label={label('Next', 'Suivant')} onClick={next}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5" /></svg></button>}
        {last && quarter === null && <footer ref={footerRef} className="yearly-recap-nav">
          <div className="yearly-share-actions"><button className="btn primary yearly-share-btn" onClick={() => { void shareImage('save'); }}><Icon name="download" size="sm" />{label('Save image', 'Enregistrer l’image')}</button><button className="btn yearly-share-btn" onClick={() => { void shareImage('copy'); }}><Icon name="copy" size="sm" />{label('Copy image', 'Copier l’image')}</button><button className="btn yearly-share-btn" title={label('Copies the image, then opens X with a text. Paste the image into your post.', 'Copie l’image, puis ouvre X avec un texte. Collez l’image dans votre message.')} onClick={() => { void shareOnX(); }}><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M18.2 2.3h3.3l-7.2 8.3 8.5 11.2h-6.7l-5.2-6.8-6 6.8H1.6l7.7-8.9L1.2 2.3H8l4.7 6.2zm-1.2 17.5h1.8L7 4.2H5.1z" /></svg>{label('Share on X', 'Partager sur X')}</button><button className="btn" onClick={onClose}>{label('Done', 'Terminer')}</button><span role="status">{shareState === 'saved' ? label('Image saved', 'Image enregistrée') : shareState === 'copied' ? label('Image copied', 'Image copiée') : shareState === 'error' ? label('Could not export the image', 'Impossible d’exporter l’image') : ''}</span></div>
        </footer>}
      </>}
    </div>
  </Overlay>;
}
