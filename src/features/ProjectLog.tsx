import { useMemo, useState } from 'react';
import { Overlay } from '@/components/overlays/Overlay';
import { Icon } from '@/components/Icon';
import { PersonAvatar } from '@/components/PersonAvatar';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { assigneeName } from '@/domain/assignees';
import { formatRelativeDay } from '@/domain/dates';
import { intlDate } from '@/lib/intl';
import { ActivityLog } from './ActivityLog';
import { activityText } from './activityText';
import type { ProjectLogTab } from './projectLogEvent';

/**
 * The project's "Comments" and "Show activity" (#666): two modals in Todoist,
 * here one dialog with a switch, so the person moves from one to the other
 * without closing anything. The activity side is the same log as everywhere.
 */
export function ProjectLog({ projectId, tab: first, onClose, onOpen }: {
  projectId: string; tab: ProjectLogTab; onClose: () => void; onOpen?: (id: string) => void;
}) {
  const { locale } = useT();
  const t = useMemo(() => activityText(locale), [locale]);
  const [tab, setTab] = useState<ProjectLogTab>(first);
  const snapshot = useStore((s) => s.snapshot);
  const project = snapshot.projects[projectId];
  const scope = useMemo(() => ({ parentProjectId: projectId }), [projectId]);
  const notes = useMemo(() => Object.values(snapshot.notes)
    .filter((n) => n.project_id === projectId && !n.item_id && !n.is_deleted)
    .sort((a, b) => b.posted_at.localeCompare(a.posted_at)), [snapshot.notes, projectId]);
  if (!project) return null;
  const heading = tab === 'comments' ? t('commentsOf', { name: project.name }) : t('activityOf', { name: project.name });
  return (
    <Overlay open onClose={onClose} label={heading} size="md">
      <div className="projectlog">
        <div className="sheet-head">
          <div><h2>{heading}</h2></div>
          <button className="iconbtn" aria-label={t('close')} onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="segmented small projectlog-switch" role="tablist">
          <button role="tab" aria-selected={tab === 'comments'} aria-pressed={tab === 'comments'} onClick={() => setTab('comments')}><Icon name="comment" size="sm" />{t('comments')}</button>
          <button role="tab" aria-selected={tab === 'activity'} aria-pressed={tab === 'activity'} onClick={() => setTab('activity')}><Icon name="clock" size="sm" />{t('title')}</button>
        </div>
        <div className="projectlog-body">
          {tab === 'activity' ? (
            <ActivityLog surface="project" scope={scope} projectId={projectId} onOpen={onOpen ? (id) => { onClose(); onOpen(id); } : undefined} />
          ) : notes.length === 0 ? (
            <div className="act-state"><Icon name="comment" /><h4>{t('commentsEmpty')}</h4><p>{t('commentsNote')}</p></div>
          ) : (
            <div className="comments-readonly">
              {notes.map((n) => (
                <div className="cm" key={n.id}>
                  <PersonAvatar id={n.posted_uid} decorative />
                  <div>
                    <div className="cm-head"><b>{n.posted_uid === snapshot.user?.id ? t('you') : assigneeName(snapshot, n.posted_uid, t('someone'))}</b>
                      <span className="act-time">{formatRelativeDay(new Date(n.posted_at), locale)} · {intlDate(locale === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(n.posted_at))}</span></div>
                    <p className="cm-body">{n.content}</p>
                  </div>
                </div>
              ))}
              <p className="act-note">{t('commentsNote')}</p>
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}
