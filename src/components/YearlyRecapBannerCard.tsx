import { useT } from '@/hooks/useT';
import { Icon } from './Icon';
import { openRecap, postponeRecap, recapPreview, recapYear, useRecapSeen } from './yearlyRecapState';
import './overlays/yearly-recap.css';

const bars = (values: number[], peak: number) => <div className="yrb-bars">{values.map((n, i) => <i key={i} className={i === peak ? 'peak' : undefined} style={{ height: `${n * 10}%` }} />)}</div>;

/** The announcement's card, drawn once `YearlyRecapBanner` has decided it shows. */
export function YearlyRecapBannerCard() {
  const { t } = useT();
  const { markSeen } = useRecapSeen();
  const preview = recapPreview();
  const year = recapYear();
  return <div className="yrb-wrap"><aside className="yrb" aria-label={t('recap.banner')}>
    <div className="yrb-text">
      <h2>{t('recap.bannerTitle', { year })}</h2>
      <div className="yrb-actions">
        <button className="yrb-open" onClick={() => { markSeen(); openRecap(); }}>{t('recap.see')}</button>
        <button className="yrb-later" onClick={postponeRecap}>{t('recap.later')}</button>
      </div>
      {!preview && <small>{t('recap.dashboardUntil')}</small>}
    </div>
    <div className="yrb-art" aria-hidden="true">
      <div className="yrb-card c1"><span>{t('recap.card.tasks')}</span>{bars([3, 4, 5, 6, 7, 9, 10, 6, 5, 4, 3, 3], 6)}</div>
      <div className="yrb-card c2"><span>{t('recap.card.days')}</span>{bars([4, 7, 6, 4, 3, 2, 1], 1)}</div>
      <div className="yrb-card c3"><span>{t('recap.card.hour')}</span>{bars([2, 4, 8, 5, 3, 2, 1], 2)}</div>
      <div className="yrb-card c4"><span>{t('recap.card.goals')}</span><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="15" fill="none" stroke="#f0d6d3" strokeWidth="5" /><circle cx="20" cy="20" r="15" fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round" strokeDasharray="62 100" transform="rotate(-90 20 20)" /></svg></div>
    </div>
    <button className="yrb-close" aria-label={t('recap.dismiss')} title={t('recap.dismiss')} onClick={markSeen}><Icon name="close" size="sm" /></button>
  </aside></div>;
}

