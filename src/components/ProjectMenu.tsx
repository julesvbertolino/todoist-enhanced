import { GoalMenuItem } from '@/features/goals/GoalMenu';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { useT } from '@/hooks/useT';
import { useStore } from '@/store/store';
import { useChoice, useConfirm } from './overlays/Confirm';
import { navigate } from '@/hooks/useRoute';
import { usePhoneBehaviour } from '@/hooks/useTouchLayout';
import type { Project } from '@/domain/types';
import { copyPending, copyText, isTemporaryId, projectEmail, todoistProjectUrl } from '@/api/links';
import { ApiError } from '@/api/client';
import { isSharedWithMe } from '@/domain/sharing';
import { menuLabel, openProjectLog } from '@/features/projectLogEvent';
import { useOutsidePress } from '@/hooks/useOutsidePress';
import { hashForProject, openInNewWindow } from '@/lib/newWindow';

export interface ProjectMenuProps {
  project: Project;
  onClose: () => void;
  /** Opens the project sheet to edit this one. */
  onEdit: () => void;
  /**
   * Adds a project beside this one. Only the sidebar offers these: "above" and
   * "below" are positions in a list, and a project's own page is not in one.
   */
  onAddAbove?: () => void;
  onAddBelow?: () => void;
  /** Where the popover hangs from, so a sidebar row and a header can differ. */
  align?: 'left' | 'right';
  /** The control it belongs to. The menu is placed against this. */
  anchor: HTMLElement | null;
}

/**
 * Everything you can do to a project, in one list.
 *
 * The same menu answers the three-dot button on a sidebar row and the one on
 * the project's own page, because they are the same question asked from two
 * places, and a second copy would be a second thing to keep in step.
 */
export function ProjectMenu({
  project, onClose, onEdit, onAddAbove, onAddBelow, align = 'left', anchor,
}: ProjectMenuProps) {
  const { t, locale } = useT();
  const log = menuLabel(locale);
  const confirm = useConfirm();
  const choose = useChoice();
  const items = useStore((s) => s.snapshot.items);
  const updateProjectFields = useStore((s) => s.updateProjectFields);
  const archiveProject = useStore((s) => s.archiveProject);
  const deleteProject = useStore((s) => s.deleteProject);
  const leaveProject = useStore((s) => s.leaveProject);
  const foreign = useStore((s) => isSharedWithMe(s.snapshot, project.id));
  const duplicateProject = useStore((s) => s.duplicateProject);
  const demo = useStore((s) => s.demo);
  const toast = useStore((s) => s.toast);
  const ref = useRef<HTMLDivElement>(null);
  const phone = usePhoneBehaviour();

  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  /* The sidebar is a scrolling box, and a menu drawn inside it is cut off at
     its edges — which is where this one lost half its items. It is drawn into
     the document instead and placed against the button it belongs to, flipping
     above it when there is no room below. */
  useLayoutEffect(() => {
    /* On a phone it is a sheet along the bottom edge, placed by the stylesheet
       against the screen rather than against a row. A row is not a useful
       anchor there: the menu is most of the height of the list it would hang
       from, and the row it belongs to is as likely to be at the bottom of the
       screen as anywhere — which put the menu off the top of it. */
    if (phone || !anchor) return;
    const menu = ref.current;
    const button = anchor.getBoundingClientRect();
    const height = menu?.offsetHeight ?? 320;
    const width = menu?.offsetWidth ?? 226;
    const margin = 8;

    const below = button.bottom + 4;
    const top = below + height > window.innerHeight - margin
      ? Math.max(margin, button.top - height - 4)
      : below;

    const wanted = align === 'right' ? button.right - width : button.left - 4;
    const left = Math.min(
      Math.max(margin, wanted),
      Math.max(margin, window.innerWidth - width - margin),
    );

    setPosition({ top, left });
  }, [anchor, align, phone]);

  /* Anywhere else, Escape, and any scroll underneath it, put it away: a menu
     placed against a button has to go when that button moves. */
  useOutsidePress(true, (target) => !!ref.current?.contains(target) || !!anchor?.contains(target), onClose);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onClose);
    // Capture: the sidebar scrolls, not the window.
    window.addEventListener('scroll', onClose, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [onClose, anchor]);

  const openTaskCount = Object.values(items).filter(
    (item) => item.project_id === project.id && !item.checked && !item.is_deleted,
  ).length;

  async function archive() {
    onClose();
    const ok = await confirm({
      title: t('project.archiveTitle'),
      body: t('project.archiveBody', { name: project.name }),
      confirmLabel: t('project.archive'),
    });
    if (ok) await archiveProject(project.id);
  }

  async function leave() {
    onClose();
    const ok = await confirm({
      title: t('project.leaveTitle'),
      body: t('project.leaveBody', { name: project.name }),
      confirmLabel: t('project.leave'),
      destructive: true,
    });
    if (!ok) return;
    if (window.location.hash.includes(project.id)) navigate('week');
    await leaveProject(project.id);
  }

  async function remove() {
    onClose();
    /* A workspace project must be archived before Todoist deletes it, so the
       question is Todoist's own: archive it, or delete it, which archives and
       deletes in the one call. */
    if (project.workspace_id && !project.is_archived) {
      const choice = await choose({
        title: t('project.cantDeleteTitle'),
        body: t('project.cantDeleteBody', { name: project.name }),
        alternateLabel: t('project.archive'),
        confirmLabel: t('project.delete'),
        destructive: true,
      });
      if (choice === 'cancel') return;
      if (choice === 'alternate') { await archiveProject(project.id); return; }
    } else {
      const ok = await confirm({
        title: t('project.deleteTitle'),
        body: t('project.deleteBody', { name: project.name, count: openTaskCount }),
        confirmLabel: t('project.delete'),
        destructive: true,
      });
      if (!ok) return;
    }
    /* A page cannot stand on a project that no longer exists, so leaving it is
       part of the deletion rather than something to discover afterwards. */
    if (window.location.hash.includes(project.id)) navigate('week');
    await deleteProject(project.id);
  }

  const menu = (
    <div
      className={`popover projectmenu${phone ? ' asSheet' : ''}`}
      role="menu"
      aria-label={t('project.actions')}
      ref={ref}
      style={phone ? undefined : {
        top: position?.top ?? -9999,
        left: position?.left ?? -9999,
        visibility: position ? undefined : 'hidden',
      }}
    >
      {!isTemporaryId(project.id) && !project.inbox_project && (
        <button className="opt" role="menuitem" onClick={() => {
          onClose();
          if (!openInNewWindow(hashForProject(project.id))) toast(t('window.blocked'));
        }}>
          <Icon name="external" size="sm" /><span>{t('window.open')}</span>
        </button>
      )}
      {!project.inbox_project && <button className="opt" role="menuitem" onClick={() => {
        onClose();
        const projectHash = `#/project/${encodeURIComponent(project.id)}`;
        if (!window.location.hash.startsWith(projectHash)) navigate('project', project.id);
        let attempts = 0;
        const openInline = () => {
          if (!window.location.hash.startsWith(projectHash)) return;
          const button = document.querySelector<HTMLButtonElement>('.coladdsection .addsection-col, .mode > .addsection-slot:last-child .addsection');
          if (button) { button.scrollIntoView({ block: 'nearest', inline: 'nearest' }); button.click(); }
          else if (attempts++ < 60) window.setTimeout(openInline, 50);
        };
        window.setTimeout(openInline, 50);
      }}>
        <Icon name="plus" size="sm" /><span>{t('section.add')}</span>
      </button>}
      {/* The Inbox is the one project that is not yours to rename, move or delete. */}
      {project.inbox_project ? (
        <button
          className="opt"
          role="menuitem"
          onClick={() => {
            onClose();
            void copyText(todoistProjectUrl(project.id)).then((ok) => toast(t(ok ? 'task.linkCopied' : 'task.linkNotCopied')));
          }}
        >
          <Icon name="link" size="sm" /><span>{t('task.copyLink')}</span>
        </button>
      ) : (<>
      {onAddAbove && onAddBelow && (
        <>
          <button className="opt" role="menuitem" onClick={() => { onClose(); onAddAbove(); }}>
            <Icon name="plus" size="sm" /><span>{t('project.addAbove')}</span>
          </button>
          <button className="opt" role="menuitem" onClick={() => { onClose(); onAddBelow(); }}>
            <Icon name="plus" size="sm" /><span>{t('project.addBelow')}</span>
          </button>
          <hr />
        </>
      )}
      <button className="opt" role="menuitem" onClick={() => { onClose(); onEdit(); }}>
        <Icon name="edit" size="sm" /><span>{t('project.edit')}</span>
      </button>
      <GoalMenuItem source={`p:${project.id}`} onClose={onClose} />
      {(demo || !isTemporaryId(project.id)) && (<>
        <button className="opt" role="menuitem" onClick={() => { onClose(); openProjectLog(project.id, 'comments'); }}>
          <Icon name="comment" size="sm" /><span>{log.comments}</span>
        </button>
        <button className="opt" role="menuitem" onClick={() => { onClose(); openProjectLog(project.id, 'activity'); }}>
          <Icon name="clock" size="sm" /><span>{log.activity}</span>
        </button>
      </>)}
      {!isTemporaryId(project.id) && !project.inbox_project && (
        <button
          className="opt"
          role="menuitem"
          onClick={() => {
            onClose();
            window.dispatchEvent(new CustomEvent('enhanced:share', { detail: { projectId: project.id } }));
          }}
        >
          <Icon name="user" size="sm" /><span>{t('project.share')}</span>
        </button>
      )}
      <button
        className="opt"
        role="menuitem"
        onClick={() => {
          onClose();
          void updateProjectFields(project.id, { is_favorite: !project.is_favorite });
        }}
      >
        <Icon name="star" size="sm" />
        <span>{project.is_favorite ? t('project.unfavourite') : t('project.favourite')}</span>
      </button>
      <button
        className="opt"
        role="menuitem"
        title={t('project.duplicateHint')}
        onClick={() => {
          onClose();
          void duplicateProject(project.id, t('project.copyOf', { name: project.name }));
        }}
      >
        <Icon name="stack" size="sm" /><span>{t('project.duplicate')}</span>
      </button>
      {/* Todoist's "email tasks to this project": anything sent to the
          address lands here as a task. Not in the demo, whose projects do not
          exist at Todoist, nor for a project that has not synced yet. */}
      {!demo && !isTemporaryId(project.id) && (
        <button
          className="opt"
          role="menuitem"
          onClick={() => {
            onClose();
            const address = projectEmail(project.id);
            void copyPending(address).then(async (ok) => {
              if (ok) { toast(t('project.emailCopied', { name: project.name })); return; }
              /* Todoist's own words when it refused, so a missing permission
                 or a plan limit can be told from a fault here. */
              const reason = await address.then(
                () => '',
                (error: unknown) => {
                  console.error('Project email refused', error);
                  return error instanceof ApiError ? `${error.status} · ${error.detail}` : String(error);
                },
              );
              toast(reason
                ? t('project.emailRefused', { reason })
                : t('project.emailNotCopied'));
            });
          }}
        >
          <Icon name="mail" size="sm" /><span>{t('project.copyEmail')}</span>
        </button>
      )}
      <hr />
      {foreign ? (
        <button className="opt danger" role="menuitem" onClick={() => void leave()}>
          <Icon name="close" size="sm" /><span>{t('project.leave')}</span>
        </button>
      ) : (<>
      <button className="opt" role="menuitem" onClick={() => void archive()}>
        <Icon name="export" size="sm" /><span>{t('project.archive')}</span>
      </button>
      <button className="opt danger" role="menuitem" onClick={() => void remove()}>
        <Icon name="close" size="sm" /><span>{t('project.delete')}</span>
      </button>
      </>)}
      </>)}
    </div>
  );

  return createPortal(menu, document.body);
}
