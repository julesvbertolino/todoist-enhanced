import { useMemo } from 'react';
import { Overlay } from '@/components/overlays/Overlay';
import { Icon } from '@/components/Icon';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { ActivityLog } from './ActivityLog';
import { activityText } from './activityText';

/**
 * A project's "Show activity" (#440). The project's own comments will sit
 * beside it in this dialog, behind a switch (#666).
 */
export function ProjectLog({ projectId, onClose, onOpen }: {
  projectId: string; onClose: () => void; onOpen?: (id: string) => void;
}) {
  const { locale } = useT();
  const t = useMemo(() => activityText(locale), [locale]);
  const project = useStore((s) => s.snapshot.projects[projectId]);
  const scope = useMemo(() => ({ parentProjectId: projectId }), [projectId]);
  if (!project) return null;
  const heading = t('activityOf', { name: project.name });
  return (
    <Overlay open onClose={onClose} label={heading} size="md">
      <div className="projectlog">
        <div className="sheet-head">
          <div><h2>{heading}</h2></div>
          <button className="iconbtn" aria-label={t('close')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="projectlog-body">
          <ActivityLog surface="project" scope={scope} projectId={projectId} onOpen={onOpen ? (id) => { onClose(); onOpen(id); } : undefined} />
        </div>
      </div>
    </Overlay>
  );
}
