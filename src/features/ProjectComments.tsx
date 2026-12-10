import { useMemo } from 'react';
import { Icon } from '@/components/Icon';
import { PersonAvatar } from '@/components/PersonAvatar';
import { assigneeName } from '@/domain/assignees';
import { formatRelativeDay } from '@/domain/dates';
import { renderMarkdown } from '@/domain/markdown';
import { renderWithMentions } from '@/domain/mentions';
import { intlDate } from '@/lib/intl';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { activityText } from './activityText';

/**
 * The comments Todoist keeps on a project itself (not on its tasks), read from
 * what the sync already brought: nothing is fetched here. Read only for now:
 * writing one needs Todoist's project-comment commands, which the app does not
 * use yet (#666).
 */
export function ProjectComments({ projectId }: { projectId: string }) {
  const { locale } = useT();
  const t = useMemo(() => activityText(locale), [locale]);
  const snapshot = useStore((s) => s.snapshot);
  const notes = useMemo(
    () => Object.values(snapshot.notes).filter((n) => n.project_id === projectId && !n.item_id && !n.is_deleted)
      .sort((a, b) => a.posted_at.localeCompare(b.posted_at)),
    [snapshot.notes, projectId],
  );
  if (notes.length === 0) {
    return <div className="act-state"><Icon name="comment" /><h4>{t('emptyComments')}</h4><p>{t('commentsReadOnly')}</p></div>;
  }
  const clock = (iso: string) => {
    const date = new Date(iso);
    const time = intlDate(locale === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
    return `${formatRelativeDay(date, locale)} · ${time}`;
  };
  return (
    <div className="projectcomments">
      {notes.map((note) => (
        <article className="pc-note" key={note.id}>
          <PersonAvatar id={note.posted_uid} decorative />
          <div className="pc-body">
            <header>
              <b>{note.posted_uid === snapshot.user?.id ? t('you') : assigneeName(snapshot, note.posted_uid, t('someone'))}</b>
              <time dateTime={note.posted_at}>{clock(note.posted_at)}</time>
            </header>
            {note.content && <div className="md" dangerouslySetInnerHTML={{ __html: renderWithMentions(note.content, renderMarkdown) }} />}
            {note.file_attachment?.file_url && (
              <a className="comment-file" href={note.file_attachment.file_url} target="_blank" rel="noopener noreferrer">
                <Icon name="file" size="sm" /><span>{note.file_attachment.file_name ?? note.file_attachment.file_url}</span>
              </a>
            )}
          </div>
        </article>
      ))}
      <p className="act-note">{t('commentsReadOnly')}</p>
    </div>
  );
}
