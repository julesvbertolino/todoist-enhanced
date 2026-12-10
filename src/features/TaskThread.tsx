import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { commentCounts } from '@/components/TaskCommentBadge';
import { ActivityLog } from './ActivityLog';
import { activityText } from './activityText';
import { TASK_ACTIVITY_EVENT } from './projectLogEvent';

const CommentThread = lazy(() => import('@/components/CommentThread').then((m) => ({ default: m.CommentThread })));

/**
 * What a task has below its fields: its comments or its activity, one at a
 * time, switched in place. The activity is only read once its side is chosen
 * (and the "…" menu's Activity entry chooses it).
 */
export function TaskThread({ itemId, projectId }: { itemId: string; projectId: string }) {
  const { locale } = useT();
  const t = useMemo(() => activityText(locale), [locale]);
  const [tab, setTab] = useState<'comments' | 'activity'>('comments');
  const count = useStore((s) => commentCounts(s.snapshot.notes).get(itemId) ?? 0);
  const scope = useMemo(() => ({ objectType: 'task' as const, objectId: itemId }), [itemId]);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => { setTab('comments'); }, [itemId]);
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== itemId) return;
      setTab('activity');
      requestAnimationFrame(() => root.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    };
    window.addEventListener(TASK_ACTIVITY_EVENT, on);
    return () => window.removeEventListener(TASK_ACTIVITY_EVENT, on);
  }, [itemId]);

  return (
    <div className="taskthread" ref={root}>
      <div className="segmented small taskthread-switch" role="tablist">
        <button role="tab" aria-selected={tab === 'comments'} aria-pressed={tab === 'comments'} onClick={() => setTab('comments')}>
          <Icon name="comment" size="sm" />{t('comments')}{count > 0 && <small>{count}</small>}
        </button>
        <button role="tab" aria-selected={tab === 'activity'} aria-pressed={tab === 'activity'} onClick={() => setTab('activity')}>
          <Icon name="clock" size="sm" />{t('title')}
        </button>
      </div>
      {tab === 'comments'
        ? <Suspense fallback={null}><CommentThread itemId={itemId} titled={false} /></Suspense>
        : <div className="taskthread-activity"><ActivityLog surface="task" scope={scope} projectId={projectId} /></div>}
    </div>
  );
}
