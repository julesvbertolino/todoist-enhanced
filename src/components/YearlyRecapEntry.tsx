import { lazy, Suspense, useEffect, useState } from 'react';
import { useT } from '@/hooks/useT';
import { recapPreview, recapYear, useRecapSeen } from './yearlyRecapState';
import './overlays/yearly-recap.css';
const YearlyRecap = lazy(() => import('./overlays/YearlyRecap').then((m) => ({ default: m.YearlyRecap })));

/** Opens the recap on request. It reads no history until then. */
export function YearlyRecapEntry() {
  const { locale } = useT();
  const fr = locale === 'fr';
  const [year, setYear] = useState<number | null>(null);
  const { markSeen } = useRecapSeen();
  useEffect(() => {
    const open = () => { markSeen(); setYear(recapYear()); };
    window.addEventListener('enhanced:yearly-recap', open);
    return () => window.removeEventListener('enhanced:yearly-recap', open);
  }, [markSeen]);
  return <>
    {recapPreview() && <div className="yearly-preview-indicator" role="status">{fr ? 'Prévisualisation locale : modifications désactivées' : 'Local preview: changes are disabled'}</div>}
    {year !== null && <Suspense fallback={null}><YearlyRecap year={year} onClose={() => setYear(null)} /></Suspense>}
  </>;
}
