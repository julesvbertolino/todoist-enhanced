import { useT } from '@/hooks/useT';
import type { RecapPeriod } from '@/domain/wrapped';
import { Icon } from './Icon';
import { openRecap, postponeRecap, useRecapSeen } from './yearlyRecapState';
import './overlays/yearly-recap.css';

/** The announcement's card, one slim line, drawn once `YearlyRecapBanner` has decided it shows. */
export function YearlyRecapBannerCard({ period }: { period: RecapPeriod }) {
  const { t } = useT();
  const { markSeen } = useRecapSeen();
  const { year, quarter } = period;
  return <div className="yrb-wrap"><aside className="yrb" aria-label={t(quarter === null ? 'recap.banner' : 'recap.quarterBanner')}>
    <div className="yrb-art" aria-hidden="true">{[5, 8, 6, 10].map((n, i) => <i key={i} style={{ height: `${n * 10}%` }} />)}</div>
    <h2>{quarter === null ? t('recap.bannerTitle', { year }) : t('recap.quarterTitle', { quarter, year })}</h2>
    <div className="yrb-actions">
      <button className="yrb-open" onClick={() => { markSeen(period); openRecap(period); }}>{t('recap.see')}</button>
      <button className="yrb-later" onClick={() => postponeRecap(period)}>{t('recap.later')}</button>
    </div>
    <button className="yrb-close" aria-label={t('recap.dismiss')} title={t('recap.dismiss')} onClick={() => markSeen(period)}><Icon name="close" size="sm" /></button>
  </aside></div>;
}
