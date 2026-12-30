import { useMenuKeys } from '@/hooks/useMenuKeys';
import { useToday } from '@/hooks/useToday';
import { isUncompletable } from '@/domain/types';
import { useSafeDisconnect } from '@/hooks/useSafeDisconnect';
import { readFolderState, writeFolderState } from '@/domain/folderState';
import { matrixRoots, matrixSettings } from '@/domain/eisenhower';
import { SidebarResize } from './SidebarResize';
import { SidebarScrollbar } from './SidebarScrollbar';
import { isToday } from '@/domain/dates';
import { viewPrefs } from '@/store/prefs';
import { assigneeItems } from '@/domain/assignees';
import { datedRoots, labelCounts, childIndex, makeChildrenOf, openItems, applyFilters } from '@/store/selectors';
import { useFilterCounts } from '@/hooks/useFilterResult';
import { FilterMark } from './FilterMark';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';
import { WorkspaceAvatar } from './WorkspaceFilter';
import { useT } from '@/hooks/useT';
import { menuLabel } from '@/features/projectLogEvent';
import { useData } from '@/hooks/useData';
import { useStore } from '@/store/store';
import { navigate, type Route } from '@/hooks/useRoute';
import { projectCounts, projectTree, rootItems, type ProjectNode } from '@/store/selectors';
import { bucketOf, monthItems, somedayItems, weekItems } from '@/domain/views';
import { markerStyle, avatarUrl } from '@/domain/colors';
import { firstName, karmaStanding } from '@/domain/karma';
import { projectIconOf } from '@/domain/projectIcons';
import { ProjectIcon } from './ProjectIcon';
import type { GroupKey, ViewId } from '@/domain/types';
import type { DropTarget } from '@/domain/dnd';
import type { TranslationKey } from '@/i18n';
import { SyncMenuItem, SyncPanel, SyncStatus } from './SyncStatus';
import { applyUpdate, useUpdateCard, useUpdateReady } from '@/lib/appUpdate';
import { UpdateCard } from './UpdateCard';
import { Droppable } from './dnd/Droppable';
import { ProjectDropRow, ProjectRowSortable } from './dnd/ProjectRowSortable';
import { coffeeUrl, FEEDBACK_URL, VERSION, displayVersion } from '@/app-info';
import { ProjectMenu } from './ProjectMenu';
import { FolderMenu } from './FolderMenu';
import { DraggableTag } from './dnd/DraggableTag';
import { dragClock } from './dnd/DragProvider';
import type { ProjectSheetTarget } from './overlays/ProjectSheet';
import { byChildOrder, byLabelOrder } from '@/domain/orderKey';
import { visibleSidebarNav, type SidebarItemId } from '@/domain/sidebar';
import { useOutsidePress } from '@/hooks/useOutsidePress';
import { openStatusEditor, useUserStatus, writeUserStatus } from '@/hooks/useUserStatus';
import { statusEndParts } from '@/domain/userStatus';

interface SidebarProps {
  route: Route;
  onAddTask: () => void;
  onSearch: () => void;
  onIssues: () => void;
  /** Opens the project sheet, to create one here or to edit that one. */
  onProjectSheet: (target: ProjectSheetTarget) => void;
  issuesCount: number;
  /**
   * 'rail' is the column beside the app. 'sheet' is the same thing shown as a
   * page on a phone, where there is no room for a column: it ignores the
   * collapsed preference, which belongs to the rail, and drops the control
   * that sets it.
   */
  variant?: 'rail' | 'sheet';
}

/**
 * The keys that reach each destination, for the hint a row shows when the
 * pointer rests on it. Kept beside the rows rather than imported from the
 * keyboard, because this is the label on a button and not the binding itself —
 * and a label that has drifted from its key is worse than no label.
 */
const GO_KEYS: Partial<Record<ViewId, string>> = {
  inbox: 'I',
  today: 'T',
  week: 'W',
  upcoming: 'U',
  someday: 'S',
  review: 'R',
  labels: 'L',
};

/** How long the pointer has to actually stay on a row before it is told. */
const HINT_DELAY_MS = 550;

export function Sidebar({
  route, onAddTask, onSearch, onIssues, onProjectSheet, issuesCount, variant = 'rail',
}: SidebarProps) {
  /* The list scrolls under the Add task area, which grows with its contents
     (the sync line, a second row of buttons). The scroller keeps as much room
     at its end as that area really takes, or the last projects sit under it
     and cannot be reached (#213). */
  const footRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (scrollTimer.current) clearTimeout(scrollTimer.current); }, []);
  useEffect(() => {
    const foot = footRef.current;
    const root = foot?.parentElement;
    if (!foot || !root) return;
    const measure = () => root.style.setProperty('--side-foot-h', `${Math.ceil(foot.getBoundingClientRect().height)}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(foot);
    return () => observer.disconnect();
  }, []);
  const { t, locale } = useT();
  const status = useUserStatus();
  const filterDay = useToday();
  const updateReady = useUpdateReady();
  const announcing = useUpdateCard();
  const { snapshot, items, childrenOf } = useData();
  const prefs = useStore((state) => state.prefs);
  const sheet = variant === 'sheet';
  const collapsed = useStore((s) => s.prefs.sidebarCollapsed) && !sheet;
  const setPrefs = useStore((s) => s.setPrefs);
  const weekLayout = useStore((s) => s.prefs.weekLayout);
  const eisenhowerEnabled = useStore((s) => s.prefs.eisenhowerEnabled);
  const sidebarNav = useStore((s) => s.prefs.sidebarNav);
  const showSearch = useStore((s) => s.prefs.sidebarSearch);
  const savedPosition = useStore((s) => s.prefs.sidebarAccountPosition);
  const atTop = savedPosition === 'top';
  const searchButton = showSearch && (
    <button className="searchbtn account-search" onClick={onSearch}>
      <Icon name="search" />
      <span>{t('nav.search')}</span>
      <kbd>⌘K</kbd>
    </button>
  );
  const showCounts = useStore((s) => s.prefs.sidebarCounts);
  const disconnect = useSafeDisconnect();
  const demo = useStore((s) => s.demo);
  const draggingProjectId = useStore((s) => s.draggingProjectId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [syncAnchor, setSyncAnchor] = useState<HTMLElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLButtonElement>(null);
  const menuKeys = useMenuKeys(menuOpen, () => { setMenuOpen(false); profileRef.current?.focus(); });
  const folderOwner = demo ? null : snapshot.user?.id;
  const [folderState, setFolderState] = useState<{ owner: string | null; values: Record<string, boolean> }>({ owner: null, values: {} });
  const openFolders = folderState.owner === folderOwner ? folderState.values : {};
  useEffect(() => {
    if (!folderOwner) { setFolderState({ owner: null, values: {} }); return; }
    const read = () => {
      try {
        const values = readFolderState(localStorage, folderOwner);
        setFolderState({ owner: folderOwner, values });
      } catch { setFolderState({ owner: folderOwner, values: {} }); }
    };
    read();
    window.addEventListener('enhanced:folders-changed', read);
    window.addEventListener('storage', read);
    return () => { window.removeEventListener('enhanced:folders-changed', read); window.removeEventListener('storage', read); };
  }, [folderOwner]);
  const toggleFolder = (id: string) => {
    const values = { ...openFolders, [id]: !(openFolders[id] ?? true) };
    setFolderState({ owner: folderOwner ?? null, values });
    if (!folderOwner) return;
    try {
      if (writeFolderState(localStorage, folderOwner, values)) window.dispatchEvent(new Event('enhanced:folders-changed'));
    } catch { /* Keep the choice for this session if storage is unavailable. */ }
  };
  /** The project row whose action menu is open, and the button it hangs from. */
  const [rowMenu, setRowMenu] = useState<{ key: string; anchor: HTMLElement } | null>(null);

  /**
   * The shortcut pill, drawn beside the row rather than inside it.
   *
   * Inside it, the only free space is the count's, and taking that away to
   * show the key hid the number the row is mostly there for — under the
   * pointer, which is where the pointer already was. It goes in the document,
   * clear of the sidebar's own scrolling box, which clips anything hanging
   * over its edge.
   */
  const [hint, setHint] = useState<{ top: number; left: number; key: string } | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hideHint = () => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = null;
    setHint(null);
  };

  const showHint = (row: HTMLElement, key?: string) => {
    hideHint();
    if (!key) return;
    // No pointer to rest anywhere, and no room beside the row either.
    if (!window.matchMedia('(hover: hover)').matches) return;
    hintTimer.current = setTimeout(() => {
      const box = row.getBoundingClientRect();
      setHint({ top: Math.round(box.top + box.height / 2), left: Math.round(box.right + 8), key });
    }, HINT_DELAY_MS);
  };

  useEffect(() => hideHint, []);

  const inboxId = snapshot.user?.inbox_project_id;
  const counts = useMemo(() => {
    if (!showCounts) return null;
    const now = new Date();
    // Several pages share the same assignees. Keep their indexes local to this calculation.
    const scopes = new Map<string, { scoped: typeof snapshot; open: typeof items; children: typeof childrenOf }>();
    const forAssignees = (selection?: string[] | null) => {
      if (selection == null) return { scoped: snapshot, open: items, children: childrenOf };
      const key = JSON.stringify(selection);
      let result = scopes.get(key);
      if (!result) {
        const scoped = { ...snapshot, items: assigneeItems(snapshot, selection) };
        result = { scoped, open: openItems(scoped), children: makeChildrenOf(childIndex(scoped)) };
        scopes.set(key, result);
      }
      return result;
    };
    const scope = (key: string) => {
      const filters = viewPrefs(prefs, key).filters;
      const { scoped, open, children } = forAssignees(filters.assignees);
      /* A project's count is Todoist's: every open task, subtasks included,
         so the Inbox and the projects read the same number in both apps. */
      /* The page lists its tasks under its own grouping and "Show subtasks"
         (#409): the count reads them from the same place. Upcoming never groups. */
      const dated = (group: GroupKey, layout: boolean) =>
        datedRoots(open, scoped, group, { subtasks: filters.showSubtasks, layout, quick: prefs.showQuickGroup, quickThreshold: prefs.quickThreshold });
      const list = key === 'upcoming' ? dated('none', false) : ['today', 'week'].includes(key) ? dated(viewPrefs(prefs, key).group, viewPrefs(prefs, key).group === 'none') : key === 'inbox' ? open : rootItems(open);
      return applyFilters(list, ['today', 'week', 'upcoming'].includes(key) ? { ...filters, includeScheduled: true } : filters, snapshot, children, filterDay).filter((item) => !isUncompletable(item));
    };
    return {
      inbox: inboxId ? scope('inbox').filter((i) => i.project_id === inboxId).length : 0,
      today: scope('today').filter((i) => {
        const bucket = bucketOf(i, now);
        return bucket === 'overdue' || bucket === 'today';
      }).length,
      /* The count has to match the page. A "My week" that no longer contains
         today must not keep counting today's work. */
      week: weekItems(scope('week'), now).filter((item) => viewPrefs(prefs, 'week').filters.includeScheduled || !isToday(item, now)).length,
      matrix: (() => {
        const filters = viewPrefs(prefs, 'matrix').filters;
        const { open } = forAssignees(filters.assignees);
        const workspaceItems = filters.workspaces.length ? open.filter((item) => filters.workspaces.includes(snapshot.projects[item.project_id]?.workspace_id ?? 'personal')) : open;
        return matrixRoots(workspaceItems, snapshot.projects, matrixSettings(prefs, snapshot.user?.start_day)).cards.filter((item) => !isUncompletable(item)).length;
      })(),
      month: monthItems(scope('month')).length,
      someday: somedayItems(scope('someday')).length,
      byProject: projectCounts(items),
    };
  }, [items, childrenOf, showCounts, inboxId, snapshot, prefs, filterDay]);

  /** Favourites are Todoist's own star, not a separate list this app keeps. */
  const favourites = useMemo(() => {
    const labels = Object.values(snapshot.labels)
      .filter((l) => l.is_favorite && !l.name.startsWith('est-'))
      .sort(byLabelOrder);
    const projects = Object.values(snapshot.projects)
      .filter((p) => p.is_favorite && !p.is_archived && !p.is_deleted)
      .sort(byChildOrder);
    const filters = Object.values(snapshot.filters ?? {})
      .filter((f) => f.is_favorite && !f.is_deleted)
      .sort(byLabelOrder);
    return { labels, projects, filters };
  }, [snapshot.labels, snapshot.projects, snapshot.filters]);
  const tags = useMemo(() => showCounts && favourites.labels.length ? labelCounts(items, snapshot) : null,
    [showCounts, favourites.labels, items, snapshot]);
  const filterCounts = useFilterCounts(favourites.filters);

  /* A menu that only closes by pressing its own button is a menu that follows
     you around the app. Anywhere else, and Escape, put it away. */
  useOutsidePress(menuOpen, (target) => !!menuRef.current?.contains(target), () => setMenuOpen(false));
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  /* The groups (favourites, my projects, a workspace) are remembered with the
     folders, under a prefix no project id can have. */
  const isGroupOpen = (key: string) => openFolders[`group:${key}`] ?? true;
  const toggleGroup = (key: string) => toggleFolder(`group:${key}`);

  const workspaceOrder = useStore((s) => s.prefs.workspaceOrder);
  const workspaces = useMemo(() => projectTree(snapshot, workspaceOrder), [snapshot, workspaceOrder]);
  const user = snapshot.user;
  const [failedAvatar, setFailedAvatar] = useState<string>();
  const avatar = avatarUrl(user);
  const karma = karmaStanding(user?.karma);
  const initials = (user?.full_name ?? '?')
    .split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  const navItem = (
    view: ViewId,
    icon: IconName,
    labelKey: TranslationKey,
    count: number,
    dropTarget?: DropTarget,
    /* Dashboard and Logbook are two entries of the one insights route. */
    page?: { id?: string; current: boolean },
  ) => {
    const button = (isOver: boolean) => (
      <button
        className={`navitem${isOver ? ' dropping' : ''}`}
        data-tour={view === 'week' ? 'week' : view === 'someday' ? 'someday' : view === 'review' ? 'review' : view === 'matrix' ? 'matrix' : view === 'filters' ? 'filters' : labelKey === 'nav.dashboard' ? 'dashboard' : labelKey === 'insights.logbook' ? 'logbook' : undefined}
        aria-current={(page ? page.current : route.view === view) ? 'page' : undefined}
        /* The key that gets here, once the pointer has actually rested on the
           row. Nobody goes looking for a shortcuts sheet, and a hint that
           appears the instant you pass over a row is a column of flashing
           labels down the side of the page. */
        onMouseEnter={(event) => showHint(event.currentTarget, GO_KEYS[view])}
        onMouseLeave={hideHint}
        onFocus={(event) => showHint(event.currentTarget, GO_KEYS[view])}
        onBlur={hideHint}
        onClick={() => navigate(view, page?.id)}
      >
        <Icon name={icon} />
        <span className="label">{t(labelKey)}</span>
        {showCounts && count > 0 && <span className="count">{count}</span>}
      </button>
    );
    if (!dropTarget) return button(false);
    return <Droppable target={dropTarget} scope="nav">{({ isOver }) => button(isOver)}</Droppable>;
  };

  const tagItem = (name: string, color: string, count?: number) => (
    <Droppable
      target={{ kind: 'label', label: name }}
      scope="nav"
      key={`tag-${name}`}
    >
      {({ isOver }) => (
        <DraggableTag name={name}>
        <button
          className={`navitem tagitem${isOver ? ' dropping' : ''}`}
          aria-current={route.view === 'label' && route.id === name ? 'page' : undefined}
          onClick={() => navigate('label', name)}
        >
          <Icon name="tag" className="taglabel" style={markerStyle(color, false)} />
          <span className="label">{name}</span>
          {showCounts && count !== undefined && count > 0 && <span className="count">{count}</span>}
        </button>
        </DraggableTag>
      )}
    </Droppable>
  );

  const visibleNav = visibleSidebarNav(sidebarNav, {
    splitToday: weekLayout !== 'unified',
    matrix: eisenhowerEnabled,
  });
  const insightsOnLogbook = route.view === 'insights' && route.id === 'logbook';

  /** One entry of the nav, by id; the order and the switches are the user's. */
  const navEntry = (id: SidebarItemId): JSX.Element => {
    switch (id) {
      case 'inbox':
        // Dropping on Inbox means filing there, which is a plain project move.
        return navItem('inbox', 'inbox', 'nav.inbox', counts?.inbox ?? 0,
          inboxId ? { kind: 'project', projectId: inboxId } : undefined);
      case 'today': return navItem('today', 'calendar', 'nav.today', counts?.today ?? 0, { kind: 'today' });
      case 'week': return navItem('week', 'week', 'nav.week', counts?.week ?? 0, { kind: 'anytime' });
      case 'month': return navItem('month', 'calendar', 'nav.month', counts?.month ?? 0, { kind: 'month' });
      case 'upcoming': return navItem('upcoming', 'upcoming', 'nav.upcoming', 0);
      case 'someday': return navItem('someday', 'someday', 'nav.someday', counts?.someday ?? 0, { kind: 'someday' });
      case 'review': return navItem('review', 'check', 'nav.review', 0);
      case 'goals': return navItem('goals', 'goal', 'nav.goals', 0);
      case 'dashboard':
        return navItem('insights', 'trend', 'nav.dashboard', 0, undefined,
          { current: route.view === 'insights' && !insightsOnLogbook });
      case 'logbook':
        return navItem('insights', 'tasks', 'insights.logbook', 0, undefined,
          { id: 'logbook', current: insightsOnLogbook });
      case 'matrix': return navItem('matrix', 'dashboard', 'nav.matrix', counts?.matrix ?? 0);
      case 'labels': return navItem('labels', 'tag', 'nav.labels', 0);
      case 'filters':
        return navItem('filters', 'filter', 'nav.filters', 0, undefined,
          { current: route.view === 'filters' || route.view === 'filter' });
    }
  };
  const navBlock = (ids: SidebarItemId[]) => ids.map((id) => <Fragment key={id}>{navEntry(id)}</Fragment>);

  /** A project row, or a folder that discloses the projects inside it. */
  const projectNode = (node: ProjectNode, keyPrefix = '', depth = 0): JSX.Element => {
    const { project, children } = node;

    if (project.is_folder) {
      const isOpen = openFolders[project.id] ?? true;
      return (
        <div key={`${keyPrefix}folder-${project.id}`}>
          {/* A folder takes a project dropped on it, which is the only thing a
              folder is for and was the one place in the sidebar you could not
              drag a project into. */}
          {node.nativeFolder ? <div className={`navrow folderrow${rowMenu?.key === `folder-${project.id}` ? ' menuopen' : ''}`}>
            <button className="navitem folderitem" aria-expanded={isOpen}
              onClick={() => toggleFolder(project.id)}>
              <Icon name="project" /><span className="label">{project.name}</span>
              <Icon name="caret" size="sm" className="disclose disclosure-chevron" />
            </button>
            {/* A folder can be renamed, and deleted once it is empty (#463). */}
            <span className="navend">
              <button
                className="navmore"
                aria-label={t('folder.actions')}
                title={t('folder.actions')}
                aria-haspopup="menu"
                aria-expanded={rowMenu?.key === `folder-${project.id}`}
                onClick={(event) => setRowMenu(rowMenu?.key === `folder-${project.id}` ? null
                  : { key: `folder-${project.id}`, anchor: event.currentTarget })}
              >
                <Icon name="more" size="sm" />
              </button>
            </span>
            {rowMenu?.key === `folder-${project.id}` && (
              <FolderMenu folderId={project.id} anchor={rowMenu.anchor} onClose={() => setRowMenu(null)} />
            )}
          </div> : <ProjectDropRow projectId={project.id}>
            <button
              className="navitem folderitem"
              data-tour="folder"
              aria-expanded={isOpen}
              onClick={() => toggleFolder(project.id)}
            >
              <Icon name="project" />
              <span className="label">{project.name}</span>
              <Icon name="caret" size="sm" className="disclose disclosure-chevron" />
            </button>
          </ProjectDropRow>}
          {isOpen && children.map((child) => projectNode(child, keyPrefix, depth + 1))}
        </div>
      );
    }

    const rowKey = `${keyPrefix}${project.id}`;
    const count = counts?.byProject.get(project.id) ?? 0;
    const folderLike = children.length > 0 && count === 0;
    const menuOpen = rowMenu?.key === rowKey;
    const childrenOpen = openFolders[project.id] ?? true;
    const customIcon = projectIconOf(project);

    const row = (
      <Droppable
        target={{ kind: 'project', projectId: project.id }}
        /* A favourite project also appears under its workspace, so the two
           rows must not claim the same droppable id. */
        scope={`nav-${keyPrefix || 'tree'}`}
        /* The other half of the same rule the row itself follows: while a
           project is being dragged the row is a position in a list, not a
           place to file anything, so the destination stands down and the
           reorder bar is the only thing the drag can land on. */
        disabled={draggingProjectId !== null}
        key={rowKey}
      >
        {({ isOver }) => (
          /* A row, not a button: the actions live beside the destination and a
             button cannot legally contain another one. */
          <ProjectRowSortable
            projectId={project.id}
            sortable={keyPrefix === ''}
            className={`${folderLike ? ' folderlike' : ''}${menuOpen ? ' menuopen' : ''}`}
            /* Held under a finger, the row itself is the anchor: the button
               this menu usually hangs from is not on the page on a phone. */
            onPressHold={(node) => setRowMenu(menuOpen ? null : { key: rowKey, anchor: node })}
          >
            <button
              className={`navitem${folderLike ? ' folderitem' : ''}${isOver ? ' dropping' : ''}`}
              data-tour={folderLike ? 'folder' : customIcon ? 'project-icon' : undefined}
              style={depth > 0 ? { paddingLeft: `${8 + depth * 16}px` } : undefined}
              aria-current={route.view === 'project' && route.id === project.id ? 'page' : undefined}
              /* A press that has just been held is a press that has just done
                 something — opened this menu, or carried the row somewhere —
                 and the click the browser sends afterwards is not a second
                 instruction to go to the project. */
              onClick={() => { if (!dragClock.justEnded()) navigate('project', project.id); }}
            >
              {
                  <span className="hash" style={markerStyle(project.color)}>
                    {customIcon
                      ? <ProjectIcon iconId={customIcon} size="sm" style={{ color: 'inherit' }} />
                      : '#'}

                  </span>
              }
              <span className="label">{project.name}</span>
            </button>

            {/* The count gives up its place to the actions under the pointer,
                which is where Todoist puts them and where the eye looks. */}
            <span className="navend">
              {showCounts && count > 0 && <span className="count">{count}</span>}
              <button
                className="navmore"
                aria-label={t('project.actions')}
                title={t('project.actions')}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={(event) =>
                  setRowMenu(menuOpen ? null : { key: rowKey, anchor: event.currentTarget })}
              >
                <Icon name="more" size="sm" />
              </button>
            </span>

            {/* A project that holds projects discloses them, the way a folder
                does. Without this its children were built, counted, and never
                drawn: nested projects simply were not in the sidebar. */}
            {children.length > 0 && (
              <button
                className={`navtwist${folderLike ? ' foldertoggle' : ''}`}
                aria-expanded={childrenOpen}
                aria-label={project.name}
                onClick={() => toggleFolder(project.id)}
              >
                <Icon name="caret" size="sm" className="disclosure-chevron" />
              </button>
            )}

            {menuOpen && (
              <ProjectMenu
                project={project}
                anchor={rowMenu?.anchor ?? null}
                onClose={() => setRowMenu(null)}
                onEdit={() => onProjectSheet({ mode: 'edit', projectId: project.id })}
                /* Only in the tree. A favourite is the same project shown a
                   second time, and "above" and "below" name positions in the
                   list it actually lives in, not in this one. */
                onAddAbove={keyPrefix !== '' ? undefined : () => onProjectSheet({
                  mode: 'create',
                  workspaceId: project.workspace_id ?? null,
                  anchor: { siblingId: project.id, position: 'above' },
                })}
                onAddBelow={keyPrefix !== '' ? undefined : () => onProjectSheet({
                  mode: 'create',
                  workspaceId: project.workspace_id ?? null,
                  anchor: { siblingId: project.id, position: 'below' },
                })}
              />
            )}
          </ProjectRowSortable>
        )}
      </Droppable>
    );

    if (children.length === 0) return row;
    return (
      <div key={`${rowKey}-tree`}>
        {row}
        {childrenOpen && children.map((child) => projectNode(child, keyPrefix, depth + 1))}
      </div>
    );
  };

  return (
    <>
    {/* Folded, the sidebar is still here and still drawn: it slides out
        (theme.css), and `inert` takes it out of the tab order and out of reach
        of a screen reader while it is away. */}
    <aside
      className={`sidebar${sheet ? ' sidebar-sheet' : ''}${atTop ? ' account-at-top' : ''}`}
      // React 18's types do not know `inert` yet; the browser does.
      {...({ inert: collapsed ? '' : undefined } as object)}
      aria-hidden={collapsed || undefined}
    >

      <SidebarScrollbar scrollRef={scrollRef} />
      <div ref={scrollRef} className={`side-scroll${showSearch ? '' : ' no-search'}`} onScroll={(event) => {
        const element = event.currentTarget;
        element.classList.add('is-scrolling');
        if (scrollTimer.current) clearTimeout(scrollTimer.current);
        scrollTimer.current = setTimeout(() => element.classList.remove('is-scrolling'), 900);
      }}>
        <nav aria-label={t('nav.projects')}>
          {navBlock(visibleNav.main)}
          {visibleNav.main.length > 0 && visibleNav.other.length > 0 && <div className="nav-gap" />}
          {navBlock(visibleNav.other)}
        </nav>

        {(favourites.labels.length > 0 || favourites.projects.length > 0 || favourites.filters.length > 0) && (
          <SideGroup
            title={t('nav.favourites')}
            open={isGroupOpen('favourites')}
            onToggle={() => toggleGroup('favourites')}
            /* The whole section, not its heading: "put this in there" is
               aimed at the box, and asking for the one line of text at the
               top of it is a target you have to be told about. */
            dropTarget={{ kind: 'favourites' }}
          >
            {favourites.projects.map((p) =>
              projectNode({ project: p, children: [] }, 'fav-'))}
            {favourites.labels.map((l) =>
              tagItem(l.name, l.color, tags?.get(l.name.toLowerCase()) ?? 0))}
            {/* The count is Todoist's answer to the query, asked again when
                the tasks change; it shows once Todoist has answered. */}
            {favourites.filters.map((f) => (
              <button
                key={`filter-${f.id}`}
                className="navitem tagitem"
                aria-current={route.view === 'filter' && route.id === f.id ? 'page' : undefined}
                onClick={() => navigate('filter', f.id)}
              >
                <FilterMark filter={f} className="taglabel" style={markerStyle(f.color, false)} />
                <span className="label">{f.name}</span>
                {showCounts && (filterCounts[f.id] ?? 0) > 0 && <span className="count">{filterCounts[f.id]}</span>}
              </button>
            ))}
          </SideGroup>
        )}

        {workspaces.map((workspace) => {
          const key = workspace.workspaceId ?? 'personal';
          return (
            <SideGroup
              key={key}
              title={workspace.name ?? t('nav.myProjects')}
              logo={workspace.workspaceId ? snapshot.workspaces[workspace.workspaceId]?.logo_big ?? null : snapshot.user?.avatar_big ?? null}
              workspaceId={workspace.workspaceId ?? 'personal'}
              open={isGroupOpen(key)}
              onOpen={() => navigate('workspace', key)}
              onToggle={() => toggleGroup(key)}
              onAdd={() => onProjectSheet({
                mode: 'create',
                workspaceId: workspace.workspaceId,
              })}
              addLabel={t('nav.addProject')}
            >
              {workspace.roots.length > 0
                ? workspace.roots.map((node) => projectNode(node))
                : <p className="side-empty">{t('nav.noProjectsYet')}</p>}
            </SideGroup>
          );
        })}
      </div>

      <div className="side-foot" ref={footRef}>
        <SyncStatus />
        {/* The announcement first; once answered, or on a phone where it floats
            over the page, the line that keeps the update at hand. */}
        {updateReady && (announcing && !sheet ? <UpdateCard /> : (
          <button className="updatebtn" onClick={applyUpdate} title={t('update.hint')}>
            <span>{t('update.available')}</span>
            <strong>{t('update.install')}</strong>
          </button>
        ))}
        <div className={`side-account-area${showSearch ? ' with-search' : ''}`}>
          {!atTop && searchButton}
          <div className="side-capsule" ref={menuRef}>
            <button
              ref={profileRef}
              className="profile"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <span className="profile-picture">
                <span className="avatar">
                  {avatar && avatar !== failedAvatar
                    ? <img src={avatar} onError={() => setFailedAvatar(avatar)} alt="" width={30} height={30} referrerPolicy="no-referrer" />
                    : initials}
                </span>
                {status?.emoji && <span className="profile-status-emoji" aria-label={status.message ?? undefined}>{status.emoji}</span>}
              </span>
              <span className="identity">
                <span className="idname">
                  <strong>{firstName(user?.full_name)}</strong>
                  <Icon name="caret" size="sm" />
                </span>
                {karma && (
                  <span className="karma" title={`${t(`karma.${karma.rank.key}` as TranslationKey)} · ${t('karma.progress', {
                    remaining: karma.remaining ?? 0,
                    next: karma.next ? t(`karma.${karma.next.key}` as TranslationKey) : '',
                  })}`}>
                    <span className="karmabar" aria-hidden="true">
                      <i style={{ width: `${karma.progress}%` }} />
                    </span>
                  </span>
                )}
              </span>
            </button>

            {/* Notifications and conflicts, one door. The dot says there is
                something behind it, and says nothing about how much. */}
            <button
              className="iconbtn bellbtn"
              data-tour="notifications"
              aria-label={t('issues.title')}
              title={t('issues.title')}
              onClick={() => { setMenuOpen(false); onIssues(); }}
            >
              <Icon name="bell" />
              {issuesCount > 0 && <span className="belldot" aria-hidden="true" />}
            </button>
            <button
              className="capsule-add"
              aria-label={t('nav.addTask')}
              title={t('nav.addTask')}
              data-tip-shortcut="Q"
              data-tip-label={t('nav.addTask')}
              onClick={() => { setMenuOpen(false); onAddTask(); }}
            >
              <Icon name="plus" />
            </button>

            {menuOpen && (
              <div ref={menuKeys} className="menu" style={{ display: 'block' }}>
                {status ? <div className="account-status">
                  <span className="account-status-emoji" aria-hidden="true">{status.emoji || <Icon name="react" size="sm" />}</span>
                  <div className="account-status-copy"><span>{status.message}</span>{status.active_until && Number.isFinite(Date.parse(status.active_until)) && (() => {
                    const end = statusEndParts(new Date(status.active_until), locale, filterDay);
                    return <small>{end.day === 'date' ? t('status.ends', { date: end.value }) : t(end.day === 'today' ? 'status.endsToday' : 'status.endsTomorrow', { time: end.value })}</small>;
                  })()}</div>
                  <div className="account-status-actions"><button type="button" aria-label={t('status.edit')} title={t('status.edit')} onClick={() => { setMenuOpen(false); openStatusEditor(profileRef.current); }}><Icon name="edit" size="sm" /></button><button type="button" aria-label={t('status.clear')} title={t('status.clear')} onClick={() => { setMenuOpen(false); void writeUserStatus(null); profileRef.current?.focus(); }}><Icon name="trash" size="sm" /></button></div>
                </div> : <button onClick={() => { setMenuOpen(false); openStatusEditor(profileRef.current); }}><Icon name="react" />{t('status.set')}</button>}
                <hr />
                <button onClick={() => { setMenuOpen(false); navigate('settings'); }}>
                  <Icon name="settings" />
                  {t('nav.settings')}
                </button>
                <button onClick={() => { setMenuOpen(false); navigate('insights', 'logbook'); }}><Icon name="tasks" />{t('insights.logbook')}</button>
                <button onClick={() => { setMenuOpen(false); navigate('insights'); }}><Icon name="trend" />{t('nav.dashboard')}</button>
                <button onClick={() => { setMenuOpen(false); navigate('review'); }}><Icon name="check" />{t('nav.review')}</button>
                <button onClick={() => { setMenuOpen(false); navigate('activity'); }}><Icon name="clock" />{menuLabel(locale).title}</button>
                <hr />
                <button onClick={() => { setMenuOpen(false); window.dispatchEvent(new Event('enhanced:changelog')); }}>
                  <Icon name="sparkles" />
                  {t('nav.whatsNew')}
                  <small>{displayVersion(VERSION)}</small>
                </button>
                <button onClick={() => { setMenuOpen(false); window.open(FEEDBACK_URL, '_blank', 'noopener,noreferrer'); }}>
                  <Icon name="bug" />
                  <span className="account-feedback-copy"><span>{t('nav.feedbackQuick')}</span></span>
                </button>
                <button onClick={() => { setMenuOpen(false); window.open(coffeeUrl('account-menu'), '_blank', 'noopener,noreferrer'); }}>
                  <Icon name="coffee" />
                  {t('nav.coffee')}
                </button>
                <SyncMenuItem onOpen={() => { setMenuOpen(false); setSyncAnchor(profileRef.current); }} onDone={() => setMenuOpen(false)} />
                <hr />
                <button className="danger" onClick={() => { setMenuOpen(false); void disconnect(); }}>
                  <Icon name="logout" />
                  {demo ? t('demo.exit') : t('nav.signOut')}
                </button>
              </div>
            )}
          </div>
          {atTop && searchButton}
        </div>
      </div>
      {syncAnchor && <SyncPanel anchor={syncAnchor} onClose={() => setSyncAnchor(null)} />}

      {hint && createPortal(
        <span className="gohint" style={{ top: hint.top, left: hint.left }} role="presentation">
          <kbd>G</kbd>
          <small>{t('keys.then')}</small>
          <kbd>{hint.key}</kbd>
        </span>,
        document.body,
      )}
      {!sheet && <SidebarResize hidden={collapsed} onCollapse={() => setPrefs({ sidebarCollapsed: true })} />}
    </aside>
    {collapsed && (
      <div className="expand-wrap">
        <button
          className="iconbtn hasdot"
          aria-label={t('nav.showSidebar')}
          title={t('nav.showSidebar')}
          onClick={() => setPrefs({ sidebarCollapsed: false })}
        >
          <Icon name="sidebar" />
          {updateReady && <span className="belldot" aria-hidden="true" />}
        </button>
      </div>
    )}
    </>
  );
}

/**
 * A titled block of the sidebar.
 *
 * The heading discloses its contents from a caret on the right, matching the
 * folders below it, and the add button only appears under the pointer so the
 * resting sidebar stays quiet.
 */
function SideGroup({
  title, logo, workspaceId, open, onToggle, onOpen, onAdd, addLabel, dropTarget, children,
}: {
  title: string;
  /** A workspace's own picture, when Todoist has one; its initial stands in when it has not. */
  logo?: string | null;
  workspaceId?: string | null;
  open: boolean;
  onToggle: () => void;
  onOpen?: () => void;
  onAdd?: () => void;
  addLabel?: string;
  /** When set, the heading itself takes a drop. */
  dropTarget?: DropTarget;
  children: React.ReactNode;
}) {
  const { t } = useT();
  const head = () => (
    <div className="side-head">
        <button className="side-headbtn" aria-expanded={onOpen ? undefined : open} onClick={onOpen ?? onToggle}>
          {workspaceId && <WorkspaceAvatar small id={workspaceId} name={title} logo={logo} />}
          <span>{title}</span>
        </button>
        {onAdd && (
          <button
            className="side-add"
            aria-label={addLabel}
            title={addLabel}
            onClick={onAdd}
          >
            <Icon name="plus" size="sm" />
          </button>
        )}
        {/* The caret ends the row, where every other disclosure in the app
            puts it; the add button sits just inside it. */}
        <button
          className="side-disclose"
          aria-expanded={open}
          aria-label={t(open ? 'nav.collapseGroup' : 'nav.expandGroup', { name: title })}
          onClick={onToggle}
        >
          <Icon name="caret" size="sm" className="disclosure-chevron" />
        </button>
    </div>
  );

  const body = (isOver: boolean) => (
    <section className={`side-group${isOver ? ' dropping' : ''}`}>
      {head()}
      {open && children}
    </section>
  );

  if (!dropTarget) return body(false);
  return (
    <Droppable target={dropTarget} scope="side-group">
      {({ isOver }) => body(isOver)}
    </Droppable>
  );
}
