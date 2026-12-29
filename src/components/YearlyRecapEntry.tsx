import { lazy, Suspense, useEffect, useState } from 'react';
import { useT } from '@/hooks/useT';
import type { RecapPeriod } from '@/domain/wrapped';
import { recapPreview, useRecapSeen } from './yearlyRecapState';
import './overlays/yearly-recap.css';
const YearlyRecap = lazy(() => import('./overlays/YearlyRecap').then((m) => ({ default: m.YearlyRecap })));

/** Opens the recap on request. It reads no history until then. */
export function YearlyRecapEntry() {
  const { t } = useT();
  const [period, setPeriod] = useState<RecapPeriod | null>(null);
  const { markSeen } = useRecapSeen();
  useEffect(() => {
    const open = (event: Event) => {
      const asked = (event as CustomEvent<RecapPeriod>).detail;
      markSeen(asked); setPeriod(asked);
    };
    window.addEventListener('enhanced:yearly-recap', open);
    return () => window.removeEventListener('enhanced:yearly-recap', open);
  }, [markSeen]);
  return <>
    {recapPreview() && <div className="yearly-preview-indicator" role="status">{t('recap.localPreview')}</div>}
    {period !== null && <Suspense fallback={null}><YearlyRecap year={period.year} quarter={period.quarter} onClose={() => setPeriod(null)} /></Suspense>}
  </>;
}
