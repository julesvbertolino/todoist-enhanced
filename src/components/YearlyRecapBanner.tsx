import { Icon } from '@/components/Icon';
import { lazy, Suspense } from 'react';
import { recapAnnouncementYear, recapToAnnounce, type RecapPeriod } from '@/domain/wrapped';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { openRecap, recapPreview, recapQuarter, recapYear, useRecapAnnounce, useRecapPostponed, useRecapSeen } from './yearlyRecapState';
import './overlays/yearly-recap.css';

/**
 * The announcement, under the title of the main pages: the year from 7 December to 7 January, a quarter during the
 * first week of the next one. It shows no figures, so it costs no request: the recap reads the history only when
 * opened.
 */
export function useRecapBanner(): RecapPeriod | null {
  const announce = useRecapAnnounce();
  const yearlyRecap = useStore((s) => s.prefs.yearlyRecap);
  const seenYearlyRecap = useStore((s) => s.prefs.seenYearlyRecap);
  const quarterlyRecap = useStore((s) => s.prefs.quarterlyRecap);
  const seenQuarterlyRecap = useStore((s) => s.prefs.seenQuarterlyRecap);
  const { seen } = useRecapSeen();
  const preview: RecapPeriod = { year: recapYear(), quarter: null };
  const period = recapPreview() ? preview
    : announce ? recapToAnnounce(new Date(), { yearlyRecap, seenYearlyRecap, quarterlyRecap, seenQuarterlyRecap }) : null;
  const postponed = useRecapPostponed(period);
  return period && !postponed && !seen(period) ? period : null;
}

export const useRecapBannerVisible = (): boolean => useRecapBanner() !== null;

/* The card is only drawn a few weeks a year: it waits in its own chunk the rest of the time (#370). */
const Card = lazy(() => import('./YearlyRecapBannerCard').then((m) => ({ default: m.YearlyRecapBannerCard })));

export function YearlyRecapBanner() {
  const period = useRecapBanner();
  if (!period) return null;
  return <Suspense fallback={null}><Card period={period} /></Suspense>;
}

/** The line stands in the dashboard from 7 December to 7 January (always in a preview); outside it the page keeps its plain button. */
export function useRecapLineVisible(): boolean {
  const enabled = useStore((s) => s.prefs.yearlyRecap);
  return recapPreview() || (enabled && recapAnnouncementYear(new Date()) !== null);
}

/** Once the announcement has gone, the recap stays one line away in the dashboard until the end of January. */
export function YearlyRecapLine() {
  const { t } = useT();
  const { seen } = useRecapSeen();
  const year = recapYear();
  if (!useRecapLineVisible()) return null;
  return <aside className="yrl" aria-label={t('recap.banner')}>
    <b className="yrl-year" aria-hidden="true">{year}</b>
    <div className="yrl-text"><strong>{t('recap.yourYear', { year })}</strong><span>{t('recap.watchOrShare')}</span></div>
    <button className="btn primary" onClick={() => openRecap()}>{seen({ year, quarter: null }) ? (t('recap.watchAgain')) : (t('recap.seeIt'))}</button>
  </aside>;
}

/** The last quarter, always one line away in the dashboard, whether or not it is announced. */
export function QuarterlyRecapButton() {
  const { t } = useT();
  const { year, quarter } = recapQuarter();
  /* Under the title rather than in the header, where a phone has no room for a second labelled button. */
  return <button type="button" className="yrq" onClick={() => openRecap({ year, quarter })}>
    {t('recap.seeQuarter', { quarter: quarter!, year })}<Icon name="arrow-right" size="sm" />
  </button>;
}
