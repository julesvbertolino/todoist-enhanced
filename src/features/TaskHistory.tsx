import { useMemo, useState } from 'react';
import { Icon } from '@/components/Icon';
import { useT } from '@/hooks/useT';
import { ActivityLog } from './ActivityLog';
import { activityText } from './activityText';

/**
 * A task's history, at the foot of its details.
 *
 * Closed until asked for, and nothing is read before: the history of a task
 * is not worth a request every time a task is opened.
 */
export function TaskHistory({ itemId, projectId }: { itemId: string; projectId: string }) {
  const { locale } = useT();
  const t = useMemo(() => activityText(locale), [locale]);
  const [open, setOpen] = useState(false);
  const scope = useMemo(() => ({ objectType: 'task' as const, objectId: itemId }), [itemId]);
  return (
    <section className="detail-section history">
      <button className="history-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} title={t('historyHint')}>
        <Icon name="clock" size="sm" />{t('history')}<Icon name="caret" size="sm" />
      </button>
      {open && <div className="history-body"><ActivityLog surface="task" scope={scope} projectId={projectId} /></div>}
    </section>
  );
}
