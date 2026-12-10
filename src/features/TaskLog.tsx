import { useMemo } from 'react';
import { Overlay } from '@/components/overlays/Overlay';
import { Icon } from '@/components/Icon';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { ActivityLog } from './ActivityLog';
import { activityText } from './activityText';

/** A task's history, in a dialog over its details (#680). Read only once it is open. */
export function TaskLog({ itemId, projectId, onClose }: { itemId: string; projectId: string; onClose: () => void }) {
  const { locale } = useT();
  const t = useMemo(() => activityText(locale), [locale]);
  const name = useStore((s) => s.snapshot.items[itemId]?.content ?? '');
  const scope = useMemo(() => ({ objectType: 'task' as const, objectId: itemId }), [itemId]);
  const heading = name ? t('activityOf', { name }) : t('taskActivity');
  return (
    <Overlay open onClose={onClose} label={heading} size="md">
      <div className="projectlog tasklog">
        <div className="sheet-head">
          <div><h2>{heading}</h2></div>
          <button className="iconbtn" aria-label={t('close')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="projectlog-body">
          <ActivityLog surface="task" scope={scope} projectId={projectId} />
        </div>
      </div>
    </Overlay>
  );
}
