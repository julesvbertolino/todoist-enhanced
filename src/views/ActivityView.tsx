import { useMemo } from 'react';
import { ActivityLog } from '@/features/ActivityLog';
import { activityText } from '@/features/activityText';
import { useT } from '@/hooks/useT';

/** Everything that happened in the account (#440). */
export function ActivityView({ onOpen }: { onOpen: (id: string) => void }) {
  const { locale } = useT();
  const t = useMemo(() => activityText(locale), [locale]);
  const scope = useMemo(() => ({}), []);
  return (
    <div className="page activitypage">
      <div className="phead">
        <div className="phead-text">
          <h1 className="ptitle">{t('title')}</h1>
          <p className="psub">{t('global')}</p>
        </div>
      </div>
      <ActivityLog surface="global" scope={scope} onOpen={onOpen} />
    </div>
  );
}
