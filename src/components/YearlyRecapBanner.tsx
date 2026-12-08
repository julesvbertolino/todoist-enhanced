import { lazy, Suspense } from 'react';
import { recapAnnouncementYear, shouldAnnounceAnnualRecap } from '@/domain/wrapped';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { openRecap, recapPreview, recapYear, useRecapAnnounce, useRecapPostponed, useRecapSeen } from './yearlyRecapState';
import './overlays/yearly-recap.css';

/**
 * The announcement, under the title of the main pages, from 7 December to 7 January. It shows pictures and no
 * figures, so it costs no request: the recap reads the history only when opened.
 */
export function useRecapBannerVisible(): boolean {
  const announce = useRecapAnnounce();
  const enabled = useStore((s) => s.prefs.yearlyRecap);
  const seenYear = useStore((s) => s.prefs.seenYearlyRecap);
  const postponed = useRecapPostponed();
  const { seen } = useRecapSeen();
  return !postponed && !seen && (recapPreview() || shouldAnnounceAnnualRecap(new Date(), enabled, seenYear, announce));
}

/* The card is only drawn from 7 December to 7 January: it waits in its own chunk the rest of the year (#370). */
const Card = lazy(() => import('./YearlyRecapBannerCard').then((m) => ({ default: m.YearlyRecapBannerCard })));

export function YearlyRecapBanner() {
  if (!useRecapBannerVisible()) return null;
  return <Suspense fallback={null}><Card /></Suspense>;
}

/** The line stands in the dashboard from 7 December to 7 January (always in a preview); outside it the page keeps its plain button. */
export function useRecapLineVisible(): boolean {
  const enabled = useStore((s) => s.prefs.yearlyRecap);
  return recapPreview() || (enabled && recapAnnouncementYear(new Date()) !== null);
}

/** Once the announcement has gone, the recap stays one line away in the dashboard until the end of January. */
export function YearlyRecapLine() {
  const { locale } = useT();
  const fr = locale === 'fr';
  const { seen } = useRecapSeen();
  const year = recapYear();
  if (!useRecapLineVisible()) return null;
  return <aside className="yrl" aria-label={fr ? 'Récap annuel' : 'Yearly recap'}>
    <b className="yrl-year" aria-hidden="true">{year}</b>
    <div className="yrl-text"><strong>{fr ? `Votre ${year} en revue` : `Your ${year} in review`}</strong><span>{fr ? 'Revoyez-le ou partagez votre image, jusqu’au 7 janvier.' : 'Watch it again or share your picture, until 7 January.'}</span></div>
    <button className="btn primary" onClick={openRecap}>{seen ? (fr ? 'Revoir' : 'Watch again') : (fr ? 'Voir' : 'See it')}</button>
  </aside>;
}
