import { recapAnnouncementYear, shouldAnnounceAnnualRecap } from '@/domain/wrapped';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { Icon } from './Icon';
import { openRecap, postponeRecap, recapPreview, recapYear, useRecapAnnounce, useRecapPostponed, useRecapSeen } from './yearlyRecapState';
import './overlays/yearly-recap.css';

const bars = (values: number[], peak: number) => <div className="yrb-bars">{values.map((n, i) => <i key={i} className={i === peak ? 'peak' : undefined} style={{ height: `${n * 10}%` }} />)}</div>;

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

export function YearlyRecapBanner() {
  const { locale } = useT();
  const fr = locale === 'fr';
  const { markSeen } = useRecapSeen();
  const preview = recapPreview();
  const year = recapYear();
  if (!useRecapBannerVisible()) return null;
  return <div className="yrb-wrap"><aside className="yrb" aria-label={fr ? 'Récap annuel' : 'Yearly recap'}>
    <div className="yrb-text">
      <h2>{fr ? `Votre année ${year} en revue` : `Your ${year} in review`}</h2>
      <div className="yrb-actions">
        <button className="yrb-open" onClick={() => { markSeen(); openRecap(); }}>{fr ? 'Voir mon récap' : 'See my recap'}</button>
        <button className="yrb-later" onClick={postponeRecap}>{fr ? 'Plus tard' : 'Later'}</button>
      </div>
      {!preview && <small>{fr ? 'Disponible dans le tableau de bord jusqu’au 7 janvier.' : 'Available in the dashboard until 7 January.'}</small>}
    </div>
    <div className="yrb-art" aria-hidden="true">
      <div className="yrb-card c1"><span>{fr ? 'vos tâches de l’année' : 'your tasks of the year'}</span>{bars([3, 4, 5, 6, 7, 9, 10, 6, 5, 4, 3, 3], 6)}</div>
      <div className="yrb-card c2"><span>{fr ? 'vos jours forts' : 'your standout days'}</span>{bars([4, 7, 6, 4, 3, 2, 1], 1)}</div>
      <div className="yrb-card c3"><span>{fr ? 'votre heure' : 'your hour'}</span>{bars([2, 4, 8, 5, 3, 2, 1], 2)}</div>
      <div className="yrb-card c4"><span>{fr ? 'vos objectifs' : 'your goals'}</span><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="15" fill="none" stroke="#f0d6d3" strokeWidth="5" /><circle cx="20" cy="20" r="15" fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round" strokeDasharray="62 100" transform="rotate(-90 20 20)" /></svg></div>
    </div>
    <button className="yrb-close" aria-label={fr ? 'Ne plus afficher' : 'Dismiss'} title={fr ? 'Ne plus afficher' : 'Dismiss'} onClick={markSeen}><Icon name="close" size="sm" /></button>
  </aside></div>;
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
