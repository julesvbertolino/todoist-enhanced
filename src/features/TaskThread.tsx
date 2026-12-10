import { lazy, Suspense, useEffect, useState } from 'react';
import { CommentThread } from '@/components/CommentThread';
import { TASK_ACTIVITY_EVENT } from './projectLogEvent';

const TaskLog = lazy(() => import('./TaskLog').then((m) => ({ default: m.TaskLog })));

/**
 * What a task has below its fields: its comments. Its activity is not here any
 * more: the "…" menu's Activity entry opens it in a dialog over the details,
 * and nothing is read until then.
 */
export function TaskThread({ itemId, projectId }: { itemId: string; projectId: string }) {
  const [log, setLog] = useState(false);

  useEffect(() => { setLog(false); }, [itemId]);
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === itemId) setLog(true); };
    window.addEventListener(TASK_ACTIVITY_EVENT, on);
    return () => window.removeEventListener(TASK_ACTIVITY_EVENT, on);
  }, [itemId]);

  return (
    <div className="taskthread">
      <CommentThread itemId={itemId} />
      {log && <Suspense fallback={null}><TaskLog itemId={itemId} projectId={projectId} onClose={() => setLog(false)} /></Suspense>}
    </div>
  );
}
