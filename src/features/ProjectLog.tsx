import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Overlay } from '@/components/overlays/Overlay';
import { Icon } from '@/components/Icon';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { ActivityLog } from './ActivityLog';
import { activityText } from './activityText';

const ProjectComments = lazy(() => import('./ProjectComments').then((m) => ({ default: m.ProjectComments })));

/**
 * A project's dialog: its own comments or its activity (#440, #666), one at a
 * time. It opens on the activity, which is what its menu entry asks for. The
 * body keeps one height, so switching never moves the window.
 */
export function ProjectLog({ projectId, onClose, onOpen }: {
  projectId: string; onClose: () => void; onOpen?: (id: string) => void;
}) {
  const { locale } = useT();
  const t = useMemo(() => activityText(locale), [locale]);
  const project = useStore((s) => s.snapshot.projects[projectId]);
  const [tab, setTab] = useState<'comments' | 'activity'>('activity');
  const scope = useMemo(() => ({ parentProjectId: projectId }), [projectId]);
  useEffect(() => { setTab('activity'); }, [projectId]);
  if (!project) return null;
  const heading = tab === 'activity' ? t('activityOf', { name: project.name }) : project.name;
  return (
    <Overlay open onClose={onClose} label={heading} size="md">
      <div className="projectlog">
        <div className="sheet-head">
          <div><h2>{heading}</h2></div>
          <button className="iconbtn" aria-label={t('close')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="segmented small projectlog-switch" role="tablist">
          <button role="tab" aria-selected={tab === 'comments'} aria-pressed={tab === 'comments'} onClick={() => setTab('comments')}>
            <Icon name="comment" size="sm" />{t('comments')}
          </button>
          <button role="tab" aria-selected={tab === 'activity'} aria-pressed={tab === 'activity'} onClick={() => setTab('activity')}>
            <Icon name="clock" size="sm" />{t('title')}
          </button>
        </div>
        <div className="projectlog-body">
          {tab === 'comments'
            ? <Suspense fallback={null}><ProjectComments projectId={projectId} /></Suspense>
            : <ActivityLog surface="project" scope={scope} projectId={projectId} onOpen={onOpen ? (id) => { onClose(); onOpen(id); } : undefined} />}
        </div>
      </div>
    </Overlay>
  );
}
