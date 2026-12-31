import { Session } from './components/Session';
import { PropertiesPrototype } from './components/PropertiesPrototype';
import { screenTop } from '@/hooks/usePageActions';
import { useDataSnapshot } from '@/hooks/useDataSnapshot';
import { openItems } from './store/selectors';
import { useLabelRenames } from './hooks/useLabelRenames';
import { seesHireNote } from '@/domain/hireNote';
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './components/Icon';
import { Sidebar } from './components/Sidebar';
import { BulkBar } from './components/BulkBar';
import { DragProvider } from './components/dnd/DragProvider';
import { Composer } from './components/overlays/Composer';
import { useTodoistLinks } from './hooks/useTodoistLinks';
const Issues = lazy(() => import('./components/overlays/Issues').then((module) => ({ default: module.Issues })));
const Search = lazy(() => import('./components/overlays/Search').then((module) => ({ default: module.Search })));
const Shortcuts = lazy(() => import('./components/overlays/Shortcuts').then((module) => ({ default: module.Shortcuts })));
const InsightsPanel = lazy(() => import('./components/overlays/InsightsPanel').then((module) => ({ default: module.InsightsPanel })));
import { unreadCount } from './domain/notifications';
import { ProjectSheet, type ProjectSheetTarget } from './components/overlays/ProjectSheet';
const Unestimated = lazy(() => import('./components/overlays/Unestimated').then((module) => ({ default: module.Unestimated })));
import { ConfirmProvider } from './components/overlays/Confirm';
import { Overlay } from './components/overlays/Overlay';
import { IconTooltips } from './components/IconTooltips';
import { QUICK_ADD, QuickAdd } from './QuickAdd';
import { WeekView } from './views/WeekView';
const TaskDetail = lazy(() => import('./components/overlays/TaskDetail').then((module) => ({ default: module.TaskDetail })));
const SearchView = lazy(() => import('./views/SearchView').then((module) => ({ default: module.SearchView })));
const UpcomingView = lazy(() => import('./views/UpcomingView').then((module) => ({ default: module.UpcomingView })));
const SimpleListView = lazy(() => import('./views/SimpleListView').then((module) => ({ default: module.SimpleListView })));
const WorkspaceView = lazy(() => import('./views/WorkspaceView').then((module) => ({ default: module.WorkspaceView })));
const ProjectView = lazy(() => import('./views/ProjectView').then((module) => ({ default: module.ProjectView })));
const LabelsView = lazy(() => import('./views/LabelsView').then((module) => ({ default: module.LabelsView })));
const FiltersView = lazy(() => import('./views/FiltersView').then((module) => ({ default: module.FiltersView })));
import { ProjectLogHost } from './features/ProjectLogHost';
import { menuLabel } from './features/projectLogEvent';
const ActivityView = lazy(() => import('./views/ActivityView').then((module) => ({ default: module.ActivityView })));
const InsightsView = lazy(() => import('./views/InsightsView').then((module) => ({ default: module.InsightsView })));
const ReviewView = lazy(() => import('./views/ReviewView').then((module) => ({ default: module.ReviewView })));
const SettingsView = lazy(() => import('./views/SettingsView').then((module) => ({ default: module.SettingsView })));
const GoalsView = lazy(() => import('./features/goals/GoalsView').then((module) => ({ default: module.GoalsView })));
const EisenhowerView = lazy(() => import('./views/EisenhowerView').then((module) => ({ default: module.EisenhowerView })));
import { ConnectView } from './views/ConnectView';
const EstimateStorageDialog = lazy(() => import('./components/overlays/EstimateStorageDialog').then((module) => ({ default: module.EstimateStorageDialog })));
const EstimateConversion = lazy(() => import('./components/overlays/EstimateConversion').then((module) => ({ default: module.EstimateConversion })));
const Walkthrough = lazy(() => import('./components/overlays/Walkthrough').then((module) => ({ default: module.Walkthrough })));
import { GoalPickerHost } from './features/goals/GoalMenu';
import { PomodoroFocus } from './components/overlays/PomodoroFocus';
const ShareSheet = lazy(() => import('./components/overlays/ShareSheet').then((module) => ({ default: module.ShareSheet })));
const RecapChoice = lazy(() => import('./components/overlays/RecapChoice').then((module) => ({ default: module.RecapChoice })));
const PomodoroAsk = lazy(() => import('./components/overlays/PomodoroAsk').then((module) => ({ default: module.PomodoroAsk })));
import { usePomodoro } from './store/pomodoro';
const Tour = lazy(() => import('./components/overlays/Tour').then((module) => ({ default: module.Tour })));
import { InstallPrompt } from './components/overlays/InstallPrompt';
import type { WhatsNewScope } from './components/overlays/WhatsNew';
const WhatsNew = lazy(() => import('./components/overlays/WhatsNew').then((module) => ({ default: module.WhatsNew })));
import { compareVersions, hasChanges, parseChangelog, unseenReleases } from './domain/changelog';
import { VERSION } from './app-info';
import { hasOnboarded, shouldAskEstimateStorage } from './domain/onboarding';
import { useStore } from './store/store';
import { FALLBACK_HOME, type Accent, type DarkStyle, type Theme } from './store/prefs';
import { ACCENT_TOKENS, accentFamily, backdropGradient, hexToHsl } from './domain/accent';
import { useT } from './hooks/useT';
import { useSelectionBlocks } from './hooks/useSelectionBlocks';
import { useKeyboard } from './hooks/useKeyboard';
import { useData } from './hooks/useData';
import { navigate, routeKey, useRoute, type Route } from './hooks/useRoute';
import { labelRoots, rootItems } from './store/selectors';
import { detectConflicts } from './domain/conflicts';
import { placementForPage } from './domain/dnd';
import { useParentEstimates } from './hooks/useParentEstimates';
import { bucketOf, monthItems, somedayItems, weekItems } from './domain/views';
import { unestimatedWorkload } from './domain/load';
import type { Item } from './domain/types';
import type { TranslationKey } from './i18n';
import { useUpdateReady } from './lib/appUpdate';
import { usePhone } from './hooks/usePhone';
import { UpdateCard } from './components/UpdateCard';
import { MacUpdateCard } from './components/MacUpdateCard';
import { YearlyRecapEntry } from './components/YearlyRecapEntry';
import { setRecapAnnounce } from './components/yearlyRecapState';
import { StatusDialog } from './components/overlays/StatusDialog';

export function App() {
  useLabelRenames();
  const { t } = useT();
  const ready = useStore((s) => s.ready);
  const connected = useStore((s) => s.connected);
  const init = useStore((s) => s.init);
  const startPolling = useStore((s) => s.startPolling);
  const locale = useStore((s) => s.prefs.locale);
  /* The matrix is optional: switched off while it is the homepage, the app opens on the week instead of an empty page (#449). */
  const homepage = useStore((s) => s.prefs.homepage === 'matrix' && !s.prefs.eisenhowerEnabled ? FALLBACK_HOME : s.prefs.homepage);
  const theme = useStore((s) => s.prefs.theme);
  const darkStyle = useStore((s) => s.prefs.darkStyle);
  const accent = useStore((s) => s.prefs.accent);
  const accentCustom = useStore((s) => s.prefs.accentCustom);
  const layout = useStore((s) => s.prefs.layout);
  const background = useStore((s) => s.prefs.background);
  const userId = useStore((s) => s.snapshot.user?.id);
  const demo = useStore((s) => s.demo);
  const walkthroughOpen = useStore((s) => s.walkthrough);
  const [tourOpen, setTourOpen] = useState(false);
  /* Null is the whole tour, for a new account. A list of versions is the tour
     of what an update brought, asked for from What's new: shorter, and with no
     first-run dialog after it. */
  const [tourVersions, setTourVersions] = useState<string[] | null>(null);
  const [onboardingStarted, setOnboardingStarted] = useState(false);
  const setupDone = useStore((s) => s.prefs.setupDone);
  const setupAsked = useRef(false);
  const setWalkthrough = useStore((s) => s.setWalkthrough);
  const beginTourPreview = useStore((s) => s.beginTourPreview);
  const endTourPreview = useStore((s) => s.endTourPreview);
  const toasts = useStore((s) => s.toasts);
  const dismissToast = useStore((s) => s.dismissToast);
  const syncState = useStore((s) => s.syncState);
  const settingsChecked = useStore((s) => s.settingsChecked);
  const settingsUnavailable = useStore((s) => s.settingsUnavailable);
  const whatsNewOn = useStore((s) => s.prefs.whatsNew);
  const seenVersion = useStore((s) => s.prefs.seenVersion);
  const setPrefs = useStore((s) => s.setPrefs);
  const [whatsNew, setWhatsNew] = useState<WhatsNewScope | null>(null);
  const announcedWhatsNew = useRef(false);
  if (whatsNew !== null) announcedWhatsNew.current = true;
  /** The account's own settings have been read at least once since loading. */
  const storage = useStore((s) => s.prefs.estimateStorage);
  const onboarded = useStore((s) => s.prefs.onboarded);
  const [storageDismissed, setStorageDismissed] = useState<string | null>(null);
  const [settled, setSettled] = useState(false);
  const [conversionRequest, setConversionRequest] = useState({ target: 'tag' as 'tag' | 'duration', request: 0 });
  const syncing = useRef(false);

  const route = useRoute();
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  /** What was typed on the page before the search took it. */
  const [searchSeed, setSearchSeed] = useState('');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [issuesOpen, setIssuesOpen] = useState(false);
  /* One right-hand panel at a time (Insights, I have time): which one is open
     is the store's to say, so opening one closes the other. */
  const insightsOpen = useStore((s) => s.sidePanel === 'insights');
  // The page makes room for Insights when the layout puts the panel beside it.
  useEffect(() => {
    document.documentElement.classList.toggle('insights-open', insightsOpen);
    return () => document.documentElement.classList.remove('insights-open');
  }, [insightsOpen]);
  const openSidePanel = useStore((s) => s.openSidePanel);
  const closeSidePanel = useStore((s) => s.closeSidePanel);
  /* Stable, or every render of App (a dialog opening, a page changing) hands
     the page new props and redraws every row of it (#367). */
  const setInsightsOpen = useCallback((open: boolean) =>
    (open ? openSidePanel('insights') : closeSidePanel('insights')), [openSidePanel, closeSidePanel]);
  /* Not a boolean: what the sheet was opened to do — create one here, or edit
     that one — is carried by the open state itself. */
  const [projectSheet, setProjectSheet] = useState<ProjectSheetTarget>(null);
  const [unestimatedOpen, setUnestimatedOpen] = useState(false);
  const [shareProject, setShareProject] = useState<string | null>(null);
  const shareUsed = useRef(false);
  if (shareProject) shareUsed.current = true;
  useEffect(() => {
    const open = (event: Event) =>
      setShareProject((event as CustomEvent<{ projectId: string }>).detail.projectId);
    window.addEventListener('enhanced:share', open);
    return () => window.removeEventListener('enhanced:share', open);
  }, []);
  /** The sidebar, shown as a page. There is no room for a column on a phone. */
  const [browseOpen, setBrowseOpen] = useState(false);
  /** Where a newly composed task should land, when it was added from a section. */
  const [placement, setPlacement] = useState<ComposerPlacement>({});

  /* A task opened as a panel behaves like Insights: beside the page, which makes room for it, not
     over it behind a veil. */
  const taskAsPanel = useStore((s) => s.prefs.taskOpen === 'panel');
  useEffect(() => {
    const on = taskAsPanel && openTaskId !== null;
    document.documentElement.classList.toggle('panel-open', on);
    return () => document.documentElement.classList.remove('panel-open');
  }, [taskAsPanel, openTaskId]);

  /* Beside the page, the task panel and Insights cannot both be up: the newer one replaces the other (#490). */
  const phone = usePhone();
  useEffect(() => {
    if (taskAsPanel && !phone && openTaskId !== null) closeSidePanel('insights');
  }, [taskAsPanel, phone, openTaskId, closeSidePanel]);
  useEffect(() => {
    if (taskAsPanel && !phone && insightsOpen) setOpenTaskId(null);
  }, [taskAsPanel, phone, insightsOpen]);

  useEffect(() => { void init(); }, [init]);
  useParentEstimates();

  /* A task or a project made before Todoist answered is opened under its
     temporary id. When the answer lands — after reconnecting, most of all —
     the panel and the address follow it to the real one instead of pointing
     at something that no longer exists. */
  const resolvedIds = useStore((s) => s.resolvedIds);
  useEffect(() => {
    if (openTaskId && resolvedIds[openTaskId]) setOpenTaskId(resolvedIds[openTaskId]);
  }, [openTaskId, resolvedIds]);
  useEffect(() => {
    const id = route.id && resolvedIds[route.id];
    const sectionId = route.sectionId && resolvedIds[route.sectionId];
    if (id || sectionId) {
      navigate(route.view, id || route.id, { sectionId: sectionId || route.sectionId });
    }
  }, [route.view, route.id, route.sectionId, resolvedIds]);
  /* A window opened with "Open in a new window" arrives with the task or the
     project view in its address (#667). Take it once, then drop it from the
     address so a reload or Back does not reopen it. The task waits for the
     local copy to have it. */
  const arrivalItem = useStore((s) => (route.taskId ? s.snapshot.items[route.taskId] : undefined));
  const setActiveView = useStore((s) => s.setActiveView);
  useEffect(() => {
    if (!route.taskId || !arrivalItem) return;
    setOpenTaskId(route.taskId);
    navigate(route.view, route.id);
  }, [route.taskId, route.view, route.id, arrivalItem]);
  useEffect(() => {
    if (!route.viewId || !route.id) return;
    setActiveView(route.id, route.viewId);
    navigate(route.view, route.id);
  }, [route.viewId, route.view, route.id, setActiveView]);
  useEffect(() => {
    if (!tourOpen) return;
    beginTourPreview();
    return endTourPreview;
  }, [tourOpen, beginTourPreview, endTourPreview]);

  /* The address bar wins, always — a shared or reopened link must land where
     it says. The homepage only fills in when there is nothing to obey. */
  useEffect(() => {
    if (ready && !window.location.hash.replace(/^#\/?/, '')) navigate(homepage);
  }, [ready, homepage]);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  /* The scheme that ended up on the page, light or dark, kept in state. With
     Theme on System the preference stays "system" while the device flips
     between the two at sunset, so it cannot be what tells the accent to run
     again: a custom accent kept the family made for light surfaces after the
     page had gone dark (#124). */
  const [scheme, setScheme] = useState<'light' | 'dark'>(
    () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );
  useEffect(() => applyTheme(theme, darkStyle, setScheme), [theme, darkStyle]);
  /* Also on `scheme`: a custom accent is two families, and which one is
     written depends on the scheme that ended up resolved. */
  useEffect(() => applyAccent(accent, accentCustom), [accent, accentCustom, scheme]);
  /* The frame, written on <html> like the theme and for the same reason: the
     stylesheet decides what each choice looks like, and theme-boot.js reads
     the copy kept in storage so the first paint is already the right one. */
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.layout = layout;
    root.dataset.background = background;
    try {
      localStorage.setItem('layout', layout);
      localStorage.setItem('background', background);
    } catch { /* storage may be blocked */ }
  }, [layout, background]);
  useEffect(() => (connected ? startPolling() : undefined), [connected, startPolling]);
  useEffect(() => {
    const replay = () => setWalkthrough(true);
    const tour = () => {
      navigate('week');
      /* Closed first, so asking again while one is somehow still up starts it afresh rather than doing nothing. */
      setTourOpen(false);
      window.setTimeout(() => { setTourVersions(null); setTourOpen(true); }, 60);
    };
    window.addEventListener('enhanced:replay-onboarding', replay);
    window.addEventListener('enhanced:tour', tour);
    return () => {
      window.removeEventListener('enhanced:replay-onboarding', replay);
      window.removeEventListener('enhanced:tour', tour);
    };
  }, [setWalkthrough]);

  /* Signing out does not unmount this component, so what it remembered of the
     last session would keep the next one — the demo again, or another account —
     from getting its own first run (#6). */
  useEffect(() => {
    if (!connected && !demo) { setOnboardingStarted(false); setupAsked.current = false; }
  }, [connected, demo]);

  // At most one settings update per distinct local day, capped at three days.
  useEffect(() => {
    if (QUICK_ADD || !ready || !connected || demo || !settingsChecked || !settled || tourOpen || walkthroughOpen || !setupDone || !hasOnboarded(userId)) return;
    const current = useStore.getState().prefs;
    if (current.surveyDismissed || current.surveyVisitDays.length >= 3) return;
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (!current.surveyVisitDays.includes(day)) setPrefs({ surveyVisitDays: [...current.surveyVisitDays, day].sort().slice(-3) });
  }, [ready, connected, demo, settingsChecked, settled, tourOpen, walkthroughOpen, setupDone, userId, setPrefs]);

  /* The first run — for a real account that has not had one, and for the demo,
     which is where most people meet this app first and is exactly where a tour
     has something to point at.

     Opened here and closed by the dialog, so asking for it again from Settings
     goes through the same door. */
  useEffect(() => {
    /* Not while the tour runs: it swaps in the demo's snapshot, whose user
       is nobody this browser has set up, and that looked like a first run (#4). */
    /* The render that closes the tour still carries the demo's user, put back
       by the time this runs: the store is asked, not the render (#212). */
    const liveUserId = useStore.getState().snapshot.user?.id;
    if (!QUICK_ADD && !tourOpen && ready && (connected || demo) && (demo || settingsChecked) && !hasOnboarded(liveUserId) && !onboardingStarted) {
      setOnboardingStarted(true);
      /* Somebody meeting the app for the first time is getting the tour; a
         list of what changed since a version they never used is not news. */
      if (!demo) setPrefs({ seenVersion: VERSION });
      navigate('week');
      setWalkthrough(true);
    }
  }, [ready, connected, demo, settingsChecked, userId, tourOpen, onboardingStarted, setPrefs, setWalkthrough]);

  /* An account set up before 2.0 is asked once for the choices that came with
     it (the look, the sidebar, what a task shows). Not the demo, which only
     ever has the first run, and not before the account's own settings have
     been read, or a second browser would ask what the first already did. */
  useEffect(() => {
    /* Asked of the store, not the render: the render that closes the tour still
       has the demo's user and the tour's settings, which looked like an account
       that had never seen the Setup (#212). */
    const live = useStore.getState();
    if (QUICK_ADD || tourOpen || !ready || !connected || demo || !settingsChecked || !hasOnboarded(live.snapshot.user?.id)) return;
    if (live.prefs.setupDone || setupAsked.current) return;
    setupAsked.current = true;
    setWalkthrough(true);
  }, [ready, connected, demo, settingsChecked, userId, tourOpen, setupDone, setWalkthrough]);

  /* The first sync after loading is what brings the account's settings — and
     with them the version already seen on another device. Asked before it,
     every new browser would announce a release the account had already read
     about elsewhere. */
  useEffect(() => {
    if (syncState === 'syncing') syncing.current = true;
    else if (syncing.current && syncState === 'idle') setSettled(true);
  }, [syncState]);

  /* What's new, once per release (#115, #148). Never on
     top of the first run, and never in the demo, which has no account to
     remember having shown it. */
  useEffect(() => {
    if (QUICK_ADD || !ready || !connected || demo || !settled || !hasOnboarded(userId)) return;
    if (tourOpen || walkthroughOpen || whatsNew || !setupDone) return;
    if (seenVersion && compareVersions(seenVersion, VERSION) >= 0) return;
    let cancelled = false;
    void import('../CHANGELOG.md?raw').then(({ default: source }) => {
      if (cancelled) return;
      const unseen = unseenReleases(parseChangelog(source), VERSION, seenVersion);
      if (whatsNewOn && hasChanges(unseen)) {
        setWhatsNew({ versions: unseen.map((release) => release.version) });
      } else {
        // Nothing new to say, or not wanted: this release counts as read.
        setPrefs({ seenVersion: VERSION });
      }
    });
    return () => { cancelled = true; };
  }, [ready, connected, demo, settled, userId, tourOpen, walkthroughOpen, whatsNew,
    seenVersion, whatsNewOn, setPrefs, setupDone]);

  /* The task the full screen carries is edited there: the window behind it would be a second editor of the same task. */
  const pomodoroFullscreen = usePomodoro((s) => s.fullscreen);
  useEffect(() => { if (pomodoroFullscreen) setOpenTaskId(null); }, [pomodoroFullscreen]);
  useEffect(() => {
    const open = (event: Event) => { const id = (event as CustomEvent<string>).detail; if (id) setOpenTaskId(id); };
    window.addEventListener('pomodoro:open-task', open);
    return () => window.removeEventListener('pomodoro:open-task', open);
  }, []);
  /* Turning the Pomodoro off ends a session still running: nothing is left to stop it. */
  const pomodoroEnabled = useStore((s) => s.prefs.pomodoroEnabled);
  useEffect(() => { if (!pomodoroEnabled) usePomodoro.getState().end(); }, [pomodoroEnabled]);
  /* A timer left by another account is not this one's. */
  useEffect(() => { if (ready && userId) usePomodoro.getState().claim(String(userId)); }, [ready, userId]);

  /* The Pomodoro arrived after the setup: whoever already went through it is
     asked how it should open, once, after What's new. */
  const pomodoroAsked = useStore((s) => s.prefs.pomodoroAsked || !s.prefs.pomodoroEnabled);
  const [askPomodoro, setAskPomodoro] = useState(false);
  const recapChoiceSeen = useStore((s) => s.prefs.recapChoiceSeen);
  const [recapPreviewClosed, setRecapPreviewClosed] = useState(false);
  useEffect(() => {
    if (QUICK_ADD || demo || !ready || !connected || !settled || !hasOnboarded(userId)) return;
    if (tourOpen || walkthroughOpen || whatsNew || !setupDone || seenVersion !== VERSION) return;
    if (!pomodoroAsked) setAskPomodoro(true);
  }, [ready, connected, demo, settled, userId, tourOpen, walkthroughOpen, whatsNew, setupDone, seenVersion, pomodoroAsked]);

  /* A note for Todoist's own people, once. Put up only when nothing else has
     the page — no tour, no first run, no What's new — so it is not lost behind
     them, and recorded on the account the moment it is shown. */
  const userEmail = useStore((s) => s.snapshot.user?.email);
  const hireNoteSeen = useStore((s) => s.prefs.hireNoteSeen);
  const setHireNote = useStore((s) => s.setHireNote);
  useEffect(() => {
    if (QUICK_ADD || demo || !ready || !connected || !settled || !hasOnboarded(userId)) return;
    if (tourOpen || walkthroughOpen || whatsNew || !setupDone || seenVersion !== VERSION) return;
    if (hireNoteSeen || !seesHireNote(userEmail)) return;
    setHireNote(true);
    setPrefs({ hireNoteSeen: true });
  }, [ready, connected, demo, settled, userId, tourOpen, walkthroughOpen, whatsNew, setupDone,
    seenVersion, hireNoteSeen, userEmail, setHireNote, setPrefs]);

  /* Development only: shows the note without a Todoist address or a fresh
     account, whether it was seen already or not. Open the app with ?hire, or
     from the console: window.dispatchEvent(new Event('enhanced:hire-note')). */
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const show = () => setHireNote(true);
    if (new URLSearchParams(window.location.search).has('hire')) show();
    window.addEventListener('enhanced:hire-note', show);
    return () => window.removeEventListener('enhanced:hire-note', show);
  }, [setHireNote]);

  const storageOpen = shouldAskEstimateStorage({
    ready: ready && connected && Boolean(userId), settled, demo, quickAdd: QUICK_ADD,
    onboarded: onboarded || hasOnboarded(userId), storage,
    busy: tourOpen || walkthroughOpen || Boolean(whatsNew) || seenVersion !== VERSION,
    dismissed: storageDismissed === userId,
  });

  /* Settings opens the whole history. With `detail.versions` the same event
     opens the window as an update would, for those releases only: how the
     "Show me" button is reached without an update to make. */
  useEffect(() => {
    const show = (event: Event) => {
      const versions = (event as CustomEvent<{ versions?: string[] } | null>).detail?.versions;
      setWhatsNew(Array.isArray(versions) ? { versions } : 'all');
    };
    window.addEventListener('enhanced:changelog', show);
    return () => window.removeEventListener('enhanced:changelog', show);
  }, []);

  /* theme-boot.js marks the Quick Add window transparent before its first
     paint; the sign-in page it shows before there is an account needs its
     background back. */
  useEffect(() => {
    if (QUICK_ADD) document.documentElement.classList.toggle('quickadd', !ready || connected);
  }, [ready, connected]);

  if (!ready) {
    // The Quick Add window stays clear until the composer can be drawn.
    if (QUICK_ADD) return null;
    return <div className="connect"><p className="empty">{t('common.loading')}</p></div>;
  }

  if (!connected) {
    return <ConnectView />;
  }

  if (QUICK_ADD) return <QuickAdd />;

  /* Until the first sync says whether this account still owes its Setup, a
     neutral screen rather than the views, which the Setup would then cover a
     few seconds later (#7). An account this browser already knows as set up
     goes straight in; a failed sync shows the app and its error. */
  const setupUnknown = !demo && !tourOpen && !settingsChecked && !settingsUnavailable && !walkthroughOpen && syncState !== 'error' && syncState !== 'offline'
    && (!userId || !hasOnboarded(userId) || !setupDone);
  if (setupUnknown) {
    return (
      <div className="connect gettingready" role="status" aria-live="polite">
        <p>{t('common.gettingReady')}</p>
        <div className="readybar" aria-hidden="true"><span /></div>
      </div>
    );
  }

  /* Nothing else is asking for the page: the recap question waits its turn, and the announcements wait for its answer.
     The question also waits for the account's settings: another device may already have answered it. */
  const pageFree = ready && connected && !demo && settled && setupDone && Boolean(seenVersion && compareVersions(seenVersion, VERSION) >= 0) && !tourOpen && !walkthroughOpen && !whatsNew && !storageOpen && pomodoroAsked && !askPomodoro;
  /* `?recaps` puts the question up on the demo, for a look at it in development. */
  const recapPreview = import.meta.env.DEV && demo && !recapPreviewClosed && new URLSearchParams(window.location.search).has('recaps');
  const askRecaps = !QUICK_ADD && (recapPreview || (pageFree && settingsChecked && !recapChoiceSeen && hasOnboarded(userId)));
  const recapAnnounce = pageFree && recapChoiceSeen && !announcedWhatsNew.current;
  return (
    <>
      <IconTooltips />
      {import.meta.env.DEV && demo && new URLSearchParams(window.location.search).has('properties-prototype') && <PropertiesPrototype />}
      <ConfirmProvider>
        <DragProvider>

          <AppShell
            route={route}
            recapAnnounce={recapAnnounce}
            openTaskId={openTaskId}
            setOpenTaskId={setOpenTaskId}
            composerOpen={composerOpen}
            setComposerOpen={setComposerOpen}
            searchOpen={searchOpen}
            setSearchOpen={setSearchOpen}
            searchSeed={searchSeed}
            openSearch={(seed) => { setSearchSeed(seed); setSearchOpen(true); }}
            shortcutsOpen={shortcutsOpen}
            setShortcutsOpen={setShortcutsOpen}
            issuesOpen={issuesOpen}
            setIssuesOpen={setIssuesOpen}
            insightsOpen={insightsOpen}
            setInsightsOpen={setInsightsOpen}
            projectSheet={projectSheet}
            setProjectSheet={setProjectSheet}
            unestimatedOpen={unestimatedOpen}
            setUnestimatedOpen={setUnestimatedOpen}
            browseOpen={browseOpen}
            setBrowseOpen={setBrowseOpen}
            placement={placement}
            setPlacement={setPlacement}
          />
        </DragProvider>
      </ConfirmProvider>

      {/* Outside the shell, and above it. The choices it offers change the
          page behind it, which is the point of showing them here. */}
      {storageOpen && !demo && !tourOpen && !walkthroughOpen && !whatsNew && <Suspense fallback={null}>
        <EstimateStorageDialog open
          onConvert={(target) => setConversionRequest((previous) => ({ target, request: previous.request + 1 }))}
          onClose={() => setStorageDismissed(userId ?? null)}
        />
      </Suspense>}
      {conversionRequest.request > 0 && <Suspense fallback={null}>
        <EstimateConversion target={conversionRequest.target} openRequest={conversionRequest.request} hideTrigger />
      </Suspense>}
      {/* Fetched on first use, then kept so that it can play its way out. */}
      {shareUsed.current && <Suspense fallback={null}><ShareSheet projectId={shareProject} onClose={() => setShareProject(null)} /></Suspense>}
      <Session />
      <PomodoroFocus />
      <GoalPickerHost />
      <MacUpdateCard enabled={!QUICK_ADD && ready && (connected || demo) && !tourOpen && !walkthroughOpen && !whatsNew} />
      {!QUICK_ADD && ready && (connected || demo) && <YearlyRecapEntry />}
      {(connected || demo) && <ProjectLogHost onOpen={setOpenTaskId} />}
      {askRecaps && <Suspense fallback={null}><RecapChoice onClose={() => setRecapPreviewClosed(true)} /></Suspense>}
      {askPomodoro && !pomodoroAsked && <Suspense fallback={null}><PomodoroAsk open onClose={() => setAskPomodoro(false)} /></Suspense>}
      {walkthroughOpen && <Suspense fallback={null}>
        <Walkthrough
        open={walkthroughOpen}
        onDone={() => setWalkthrough(false)}
        onTour={() => {
          /* At once, in the same breath as the setup closing: a gap between the two is
             where "What's new" used to slip in on top of the tour. */
          navigate('week');
          setTourVersions(null);
          setTourOpen(true);
        }}
      />
      </Suspense>}
      {tourOpen && <Suspense fallback={null}><Tour
        open={tourOpen}
        versions={tourVersions}
        onDone={() => {
          setTourOpen(false);
          setTourVersions(null);
        }}
      /></Suspense>}
      {whatsNew !== null && <Suspense fallback={null}>
        <WhatsNew
        scope={whatsNew}
        onSeeChangelog={() => {
          setPrefs({ seenVersion: VERSION });
          setWhatsNew('all');
        }}
        onClose={() => {
          if (whatsNew !== 'all') setPrefs({ seenVersion: VERSION });
          setWhatsNew(null);
        }}
        onShowMe={(versions) => {
          // Read, as closing it is; then the tour of what was in it, on My week.
          setPrefs({ seenVersion: VERSION });
          setWhatsNew(null);
          navigate('week');
          setTourVersions(versions);
          window.setTimeout(() => setTourOpen(true), 100);
        }}
      />
      </Suspense>}

      {/* Both lanes are always in the page, empty when there is nothing to
          say: a live region has to exist before its text is put in, or most
          screen readers never read it (#136). A confirmation waits its turn
          (`status`); a refusal from Todoist is read out at once (`alert`).
          Only what was added is read, not the whole lane again. The stack
          looks the same as it always did. */}
      <div className="toasts">
        {(['status', 'alert'] as const).map((lane) => (
          <div
            className="toastlane"
            key={lane}
            role={lane}
            aria-live={lane === 'alert' ? 'assertive' : 'polite'}
            aria-atomic="false"
          >
            {toasts.filter((toast) => (toast.tone === 'error') === (lane === 'alert')).map((toast) => (
              <div className="toast" key={toast.id}>
                <span>{toast.message}</span>
                {toast.undo && (
                  <button
                    className="toastundo"
                    aria-label={`${t('common.undo')} — ${toast.message}`}
                    onClick={() => { toast.undo?.(); dismissToast(toast.id); }}
                  >
                    {t('common.undo')}
                  </button>
                )}
                {toast.action && (
                  <button onClick={() => { toast.action?.run(); dismissToast(toast.id); }}>
                    {toast.action.label}
                  </button>
                )}
                {/* Only puts the toast away. What Undo would do stays reachable
                    with ⌘Z, and a deletion still goes out when its own wait is
                    over: closing it neither sends it early nor cancels it. */}
                <button
                  className="toastclose"
                  aria-label={t('common.close')}
                  onClick={() => dismissToast(toast.id)}
                >
                  <Icon name="close" size="sm" />
                </button>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

interface ShellProps {
  route: Route;
  openTaskId: string | null;
  setOpenTaskId: (id: string | null) => void;
  composerOpen: boolean;
  setComposerOpen: (open: boolean) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  /** What had already been typed when the search was opened by typing. */
  searchSeed: string;
  openSearch: (seed: string) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  /** The yearly recap may be announced: nothing else is asking for attention. */
  recapAnnounce: boolean;
  issuesOpen: boolean;
  setIssuesOpen: (open: boolean) => void;
  insightsOpen: boolean;
  setInsightsOpen: (open: boolean) => void;
  projectSheet: ProjectSheetTarget;
  setProjectSheet: (target: ProjectSheetTarget) => void;
  unestimatedOpen: boolean;
  setUnestimatedOpen: (open: boolean) => void;
  browseOpen: boolean;
  setBrowseOpen: (open: boolean) => void;
  placement: ComposerPlacement;
  setPlacement: (placement: ComposerPlacement) => void;
}

export interface ComposerPlacement {
  minutes?: number;
  responsibleUid?: string | null;
  projectId?: string;
  sectionId?: string;
  date?: string;
  labels?: string[];
  priority?: 1 | 2 | 3 | 4;
}

/**
 * Writes a concrete light or dark scheme onto the document.
 *
 * The stylesheet is never asked what the device prefers: `data-theme` always
 * names one of the two real themes, and resolving "system" — including
 * following the device when it changes its mind mid-session — happens here.
 * One place decides, so there is one dark palette rather than two that drift.
 *
 * Every time the scheme is resolved it is also reported, so what is derived
 * from it (a custom accent) is redone when the device changes its mind.
 *
 * The resolved choice is mirrored into local storage because index.html reads
 * it before the first paint. Without that the page opens white and turns dark
 * a moment later, once preferences have loaded out of IndexedDB.
 */
function applyTheme(
  theme: Theme, darkStyle: DarkStyle, onResolved: (scheme: 'light' | 'dark') => void,
): (() => void) | undefined {
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const resolved = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
    root.dataset.theme = resolved;
    /* Pure black is a way of being dark, so it only exists while the scheme is dark (#346). */
    if (resolved === 'dark' && darkStyle === 'amoled') root.dataset.dark = 'amoled';
    else delete root.dataset.dark;
    onResolved(resolved);
    try { localStorage.setItem('theme', theme); localStorage.setItem('darkStyle', darkStyle); } catch { /* storage may be blocked */ }
    paintBrowserChrome();
  };
  apply();
  // Only "system" is a standing question. A fixed choice has nothing to listen for.
  if (theme !== 'system') return undefined;
  media.addEventListener('change', apply);
  return () => media.removeEventListener('change', apply);
}

/**
 * Writes the chosen brand colour onto the document.
 *
 * Only the name travels. Which nine values that name stands for — and which
 * of its two schemes applies — is the stylesheet's business, which is what
 * keeps a green accent from being a green mark on surfaces still tinted red.
 */
function applyAccent(accent: Accent, custom: string): void {
  const root = document.documentElement;
  root.dataset.accent = accent;

  /* A named accent is nine families already written in the stylesheet. A
     custom one is built here, by the same recipe, and set as inline custom
     properties — which is also why they are cleared again on the way out, or
     the last custom colour would keep overriding the named one. */
  for (const token of ACCENT_TOKENS) root.style.removeProperty(`--${token}`);

  const hsl = accent === 'custom' ? hexToHsl(custom) : null;
  if (hsl) {
    const scheme = root.dataset.theme === 'dark' ? 'dark' : 'light';
    for (const [token, value] of Object.entries(accentFamily(custom, scheme))) {
      root.style.setProperty(`--${token}`, value);
    }
    /* The sidebar is black in AMOLED, whatever the custom accent would tint it. */
    if (root.dataset.dark === 'amoled') root.style.setProperty('--sidebar', '#000');
  }

  /* The coloured background is drawn from whatever `--accent` ended up being,
     read back off the page so named and custom colours go through one door. */
  const backdrop = backdropGradient(getComputedStyle(root).getPropertyValue('--accent').trim());
  root.style.setProperty('--back-gradient', backdrop);

  try {
    localStorage.setItem('backdrop', backdrop);
    localStorage.setItem('accent', accent);
    localStorage.setItem('accentCustom', custom);
    /* Both schemes, because index.html has to write these before the first
       paint and cannot run the recipe. It picks the one it needs once it has
       resolved the theme, the same way this function just did. */
    localStorage.setItem('accentVars', hsl
      ? JSON.stringify({
        light: accentFamily(custom, 'light'),
        dark: accentFamily(custom, 'dark'),
      })
      : '');
  } catch { /* storage may be blocked */ }
  paintBrowserChrome();
}

/**
 * Hands the accent to the browser's own chrome — the address bar on Android,
 * the task switcher, the title bar of an installed window.
 *
 * Read back off the document rather than mapped here, so there is still only
 * one place that knows what a colour name means. The manifest's `theme_color`
 * cannot follow: it is a static file read at install time, so it keeps the
 * default red and names the app rather than this device's preference.
 */
function paintBrowserChrome(): void {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  /* Pure black blends the status bar into the page; otherwise it wears the accent. */
  const accent = document.documentElement.dataset.dark === 'amoled'
    ? '#000000'
    : getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  if (accent) meta.setAttribute('content', accent);
}

/** The pages that list tasks to work through, which is where "I have time" is offered (#159). */
const TIME_PAGES = new Set<Route['view']>(['week', 'today', 'project', 'label', 'inbox', 'month', 'someday']);

function AppShell({
  route: liveRoute, recapAnnounce, openTaskId, setOpenTaskId, composerOpen, setComposerOpen,
  searchOpen, setSearchOpen, searchSeed, openSearch, shortcutsOpen, setShortcutsOpen,
  issuesOpen, setIssuesOpen,
  insightsOpen, setInsightsOpen, projectSheet, setProjectSheet,
  unestimatedOpen, setUnestimatedOpen, browseOpen, setBrowseOpen,
  placement, setPlacement,
}: ShellProps) {
  const { t, locale } = useT();
  /* Fetched on first use, then kept so that it can play its way out. */
  const insightsUsed = useRef(false);
  if (insightsOpen) insightsUsed.current = true;
  /* The navigation answers a click at once; the page it leads to is drawn
     behind it, and a second click starts over rather than waiting (#514).
     Everything that describes the page on screen follows the page. */
  const route = useDeferredValue(liveRoute);
  useEffect(() => { setRecapAnnounce(recapAnnounce); }, [recapAnnounce]);
  const { snapshot, items, childrenOf } = useData(route.view === 'project' ? `project:${route.id}` : route.view === 'label' ? `label:${route.id}` : route.view === 'filter' ? `filter:${route.id}` : route.view);
  const conflictSettings = useStore((s) => s.prefs.conflicts);
  const quickThreshold = useStore((s) => s.prefs.quickThreshold);
  const demo = useStore((s) => s.demo);
  const updateReady = useUpdateReady();
  const phone = usePhone();
  const sidebarCollapsed = useStore((s) => s.prefs.sidebarCollapsed);
  const clearSelection = useStore((s) => s.clearSelection);

  const roots = useMemo(() => rootItems(items), [items]);
  const snapshotForBell = useDataSnapshot();
  const conflictCount = useMemo(
    () => detectConflicts(roots, childrenOf, conflictSettings, quickThreshold).length + unreadCount(snapshotForBell),
    [roots, childrenOf, conflictSettings, quickThreshold, snapshotForBell],
  );

  /** Whatever the page in front is showing, so the dialogs never describe another one. */
  const { contextItems, contextLabel } = useMemo(() => {
    switch (route.view) {
      case 'project': {
        const project = route.id ? snapshot.projects[route.id] : undefined;
        return {
          contextItems: roots.filter((i) => i.project_id === route.id),
          contextLabel: project?.name ?? t('nav.projects'),
        };
      }
      case 'label':
        return {
          contextItems: route.id ? labelRoots(items, route.id, snapshot) : [],
          contextLabel: route.id ?? '',
        };
      case 'week':
        return {
          /* The page's own scope, or the header and every dialog opened from
             it would describe a week this page is not showing. */
          contextItems: weekItems(roots),
          contextLabel: t('nav.week'),
        };
      case 'today': {
        const now = new Date();
        return {
          contextItems: roots.filter((i) => {
            const bucket = bucketOf(i, now);
            return bucket === 'overdue' || bucket === 'today';
          }),
          contextLabel: t('nav.today'),
        };
      }
      case 'upcoming':
        return { contextItems: roots.filter((item) => ['overdue', 'today', 'upcoming'].includes(bucketOf(item))), contextLabel: t('nav.upcoming') };
      case 'review':
        return { contextItems: weekItems(roots), contextLabel: t('nav.review') };
      case 'month':
        return { contextItems: monthItems(roots), contextLabel: t('nav.month') };
      case 'someday':
        return { contextItems: somedayItems(roots), contextLabel: t('nav.someday') };
      case 'inbox': {
        const inboxId = snapshot.user?.inbox_project_id;
        return {
          contextItems: inboxId ? roots.filter((i) => i.project_id === inboxId) : [],
          contextLabel: t('nav.inbox'),
        };
      }
      case 'matrix':
        return { contextItems: roots, contextLabel: t('nav.matrix') };
      case 'activity':
        return { contextItems: roots, contextLabel: menuLabel(locale).title };
      default:
        return { contextItems: roots, contextLabel: t(`nav.${route.view}` as TranslationKey) };
    }
  }, [route, roots, items, snapshot, t, locale]);

  /* The estimate pass is for the page in front, unless something else names
     the tasks: the "I have time" panel hands over the ones it set aside. */
  const [unestimatedFor, setUnestimatedFor] = useState<Item[] | null>(null);
  const unestimatedItems = useMemo(
    () => unestimatedOpen ? unestimatedWorkload(unestimatedFor ?? contextItems, childrenOf) : [],
    [unestimatedOpen, unestimatedFor, contextItems, childrenOf],
  );

  /* Every way out of the browse page is a navigation, so one effect closes it
     rather than each of its thirty buttons remembering to. */
  useEffect(() => setBrowseOpen(false), [liveRoute.view, liveRoute.id, liveRoute.sectionId, setBrowseOpen]);

  /* The "I have time" panel answers about the page it is on. A page with no
     pill for it (Upcoming, Insights, the review) has nothing to ask it of, so
     going there puts the panel away rather than leaving it over a page it
     cannot speak for. The duration is kept for when you come back. */
  const closeSidePanel = useStore((s) => s.closeSidePanel);
  useEffect(() => {
    if (!TIME_PAGES.has(route.view)) closeSidePanel('time');
  }, [route.view, closeSidePanel]);

  /* A selection belongs to the page it was made on. Carrying it to the next
     one would leave a bar offering to delete tasks that are no longer shown. */
  useEffect(() => clearSelection(), [route.view, route.id, route.sectionId, route.query, clearSelection]);
  useEffect(() => {
    const onBackground = (event: MouseEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const target = event.target as Element | null;
      if (!target || target.closest('[data-task-id], .bulkbar, [role="dialog"], .popover, .datepanel, .fselect-list, button, a, input, textarea, select')) return;
      clearSelection();
    };
    document.addEventListener('click', onBackground, true);
    return () => document.removeEventListener('click', onBackground, true);
  }, [clearSelection]);


  useEffect(() => {
    document.querySelector<HTMLElement>('.screen.active')?.scrollTo({ top: 0 });
  }, [route.view, route.id]);

  /**
   * Whether the page's own heading has scrolled out of sight.
   *
   * Watched rather than measured on every scroll: the question is only ever
   * "is that element still on the screen", which is the one question an
   * intersection observer answers without running anything while nothing is
   * happening.
   */
  const mobileTitleRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const screen = document.querySelector('.screen.active');
    mobileTitleRef.current?.classList.remove('shown');
    if (!screen) return;
    const watch = new IntersectionObserver(
      ([entry]) => mobileTitleRef.current?.classList.toggle('shown', !entry.isIntersecting),
      // Out of sight is under the bar, not past the top of the screen behind it.
      { root: screen, threshold: 0, rootMargin: `-${screenTop(screen)}px 0px 0px` },
    );
    const attach = () => {
      const heading = screen.querySelector('.ptitle');
      if (!heading) return false;
      watch.observe(heading);
      return true;
    };
    const pending = new MutationObserver(() => { if (attach()) pending.disconnect(); });
    if (!attach()) pending.observe(screen, { childList: true, subtree: true });
    return () => { pending.disconnect(); watch.disconnect(); };
    // A new page brings a new heading to watch.
  }, [route.view, route.id]);

  /* Whether the page has been scrolled at all: the bar on a phone is clear
     at the top of a page and blurs once something goes under it (#291). */
  const mobileTopRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const screen = document.querySelector('.screen.active');
    if (!screen) { mobileTopRef.current?.classList.remove('scrolled'); return; }
    const sync = () => mobileTopRef.current?.classList.toggle('scrolled', screen.scrollTop > 4);
    sync();
    screen.addEventListener('scroll', sync, { passive: true });
    return () => screen.removeEventListener('scroll', sync);
  }, [route.view, route.id]);

  const openTask = useCallback((id: string) => setOpenTaskId(id), [setOpenTaskId]);
  // A link to a Todoist item the app has opens here instead of in Todoist (#419).
  useTodoistLinks(openTask, useCallback(() => setOpenTaskId(null), [setOpenTaskId]));
  const addTask = () => {
    setPlacement(placementForPage(route, snapshot.user?.inbox_project_id));
    setComposerOpen(true);
  };

  /* Every key the app answers, in one listener. It is called here rather than
     in `App` because deleting a task asks for confirmation, and the dialog
     that asks lives inside this shell. */
  useSelectionBlocks();
  /* The page in front is still the one being left until the next is drawn. */
  const navigating = useRef(false);
  useLayoutEffect(() => { navigating.current = route !== liveRoute; }, [route, liveRoute]);
  useKeyboard({
    openTask,
    openSearch,
    openComposer: addTask,
    openShortcuts: () => setShortcutsOpen(true),
    navigating: () => navigating.current,
  });
  const addTaskTo = useCallback((next: ComposerPlacement) => {
    setPlacement(next);
    setComposerOpen(true);
  }, [setPlacement, setComposerOpen]);
  const openInsights = useCallback(() => setInsightsOpen(true), [setInsightsOpen]);
  const openUnestimated = useCallback((tasks?: Item[]) => {
    // A click hands its event to whatever it calls: only a list is a list.
    setUnestimatedFor(Array.isArray(tasks) ? tasks : null);
    setUnestimatedOpen(true);
  }, [setUnestimatedOpen]);
  const viewProps = useMemo(() => ({
    onOpen: openTask,
    onInsights: openInsights,
    onUnestimated: openUnestimated,
    onAddTaskTo: addTaskTo,
    onProjectSheet: setProjectSheet,
  }), [openTask, openInsights, openUnestimated, addTaskTo, setProjectSheet]);

  // Overlay state belongs to the shell; keep the unchanged page subtree intact.
  const pageContent = useMemo(() => (<Suspense fallback={<p role="status">{t('common.loading')}</p>}>
          {route.view === 'week' && (
            <WeekView {...viewProps} scope="all" />
          )}
          {route.view === 'workspace' && <WorkspaceView key={`${snapshot.user?.id}:${route.id}`} workspaceId={route.id ?? 'personal'} />}
          {route.view === 'today' && <WeekView {...viewProps} scope="today" />}
          {route.view === 'search' && <SearchView query={route.query ?? ''} onOpen={openTask} />}
          {route.view === 'upcoming' && <UpcomingView {...viewProps} />}
          {route.view === 'month' && <SimpleListView kind="month" {...viewProps} />}
          {route.view === 'someday' && <SimpleListView kind="someday" {...viewProps} />}
          {/* The Inbox is a project like the others, with sections of its own
             : it is drawn by the project page, which is what shows them. */}
          {route.view === 'inbox' && (snapshot.user?.inbox_project_id
            ? <ProjectView projectId={snapshot.user.inbox_project_id} {...viewProps} />
            : <SimpleListView kind="inbox" {...viewProps} />)}
          {route.view === 'label' && route.id && (
            <SimpleListView kind="label" labelName={route.id} {...viewProps} />
          )}
          {route.view === 'labels' && <LabelsView />}
          {route.view === 'filters' && <FiltersView />}
          {route.view === 'filter' && route.id && (
            <SimpleListView key={route.id} kind="filter" filterId={route.id} {...viewProps} />
          )}
          {route.view === 'matrix' && (
            <EisenhowerView onOpen={openTask} onUnestimated={openUnestimated} />
          )}
          {route.view === 'project' && route.id && (
            <ProjectView projectId={route.id} revealSectionId={route.sectionId} {...viewProps} />
          )}
          {route.view === 'goals' && <GoalsView id={route.id} onOpen={openTask} />}
          {route.view === 'review' && <ReviewView onOpen={openTask} />}
          {route.view === 'activity' && <ActivityView onOpen={openTask} />}
          {route.view === 'insights' && <InsightsView onOpen={openTask} />}
          {route.view === 'settings' && <SettingsView />}
  </Suspense>), [route.view, route.id, route.sectionId, route.query, snapshot.user?.id,
    snapshot.user?.inbox_project_id, viewProps, openTask, openUnestimated, t]);

  const insightsProject = route.view === 'project' ? route.id : route.view === 'inbox' ? snapshot.user?.inbox_project_id : undefined;
  return (
    <div
      className={`app${demo ? ' demo' : ''}${sidebarCollapsed ? ' collapsed' : ''}`}
    >
      <StatusDialog />
      <Sidebar
        route={liveRoute}
        onAddTask={addTask}
        onSearch={() => setSearchOpen(true)}
        onIssues={() => setIssuesOpen(true)}
        onProjectSheet={setProjectSheet}
        issuesCount={conflictCount}
      />

      <main className="workspace">
        <header ref={mobileTopRef} className="mobile-top">
          {/* This opened My week, whatever it said. It opens the navigation. */}
          <button
            className="iconbtn hasdot"
            aria-label={t('nav.openNavigation')}
            onClick={() => setBrowseOpen(true)}
          >
            <Icon name="menu" />
            {/* A new version waits at the foot of the navigation: the dot says where to look. */}
            {updateReady && <span className="belldot" aria-hidden="true" />}
          </button>
          {/* The page names itself twice on a phone — once in this bar and once
              as the heading under it — which costs a row of a short screen to
              say nothing. The bar holds the name back until the heading has
              scrolled away, which is the same title arriving where it is
              needed rather than a second one standing beside it. */}
          <strong ref={mobileTitleRef}>{contextLabel}</strong>
          <span className="mobile-top-end">
            {/* The page's Display button comes here once its header has scrolled away (#703). */}
            <span className="mobile-top-actions" />
            {/* The demo said so in a banner that cost a row of a short screen;
                it is a chip now, and the way out is where it always was, in
                the navigation (#291). */}
            {demo && (
              <button className="demochip" onClick={() => setBrowseOpen(true)}>{t('demo.chip')}</button>
            )}
            <button className="iconbtn" aria-label={t('nav.search')} onClick={() => setSearchOpen(true)}>
              <Icon name="search" />
            </button>
          </span>
        </header>

        {/* Which page is drawn, which can be a moment behind the address (#514). */}
        <section className="screen active" data-route={routeKey(route)}>
          {pageContent}
        </section>

        <nav className="mobile-nav" aria-label={t('nav.projects')}>
          <button
            aria-current={liveRoute.view === 'inbox' ? 'page' : undefined}
            onClick={() => navigate('inbox')}
           aria-label={t('nav.inbox')}>
            <Icon name="inbox" size="lg" />
            {t('nav.tab.inbox')}
          </button>
          <button
            aria-current={liveRoute.view === 'week' ? 'page' : undefined}
            onClick={() => navigate('week')}
           aria-label={t('nav.week')}>
            <Icon name="week" size="lg" />
            {t('nav.tab.week')}
          </button>
          <button className="fab" aria-label={t('nav.addTask')} onClick={addTask}>
            {/* The stylesheet paints the round accent disc on this wrapper. */}
            <i><Icon name="plus" /></i>
          </button>
          <button
            aria-current={liveRoute.view === 'upcoming' ? 'page' : undefined}
            onClick={() => navigate('upcoming')}
           aria-label={t('nav.upcoming')}>
            <Icon name="upcoming" size="lg" />
            {t('nav.tab.upcoming')}
          </button>
          {/* Browse was here and in the bar at the top of every page, which is
              one destination taking two of the five places a phone has. It
              stays at the top, where a burger menu is on every phone, and the
              slot it gives up goes to a destination: Someday, which was
              otherwise two taps away behind that same menu. */}
          <button
            aria-current={liveRoute.view === 'someday' ? 'page' : undefined}
            onClick={() => navigate('someday')}
           aria-label={t('nav.someday')}>
            <Icon name="someday" size="lg" />
            {t('nav.tab.someday')}
          </button>
        </nav>
      </main>

      <Composer
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        defaultProjectId={placement.projectId}
        defaultSectionId={placement.sectionId}
        defaultDate={placement.date}
        defaultMinutes={placement.minutes}
        defaultLabels={placement.labels}
        defaultPriority={placement.priority}
        defaultResponsibleUid={placement.responsibleUid}
      />
      {openTaskId !== null && <Suspense fallback={null}>
        <TaskDetail
          taskId={openTaskId}
          onClose={() => setOpenTaskId(null)}
          onOpen={openTask}
        />
      </Suspense>}
      {issuesOpen && <Suspense fallback={null}><Issues open onClose={() => setIssuesOpen(false)} onOpen={openTask} /></Suspense>}
      {searchOpen && <Suspense fallback={null}><Search
        open
        seed={searchSeed}
        onClose={() => setSearchOpen(false)}
        onOpen={openTask}
      /></Suspense>}
      {shortcutsOpen && <Suspense fallback={null}><Shortcuts open onClose={() => setShortcutsOpen(false)} /></Suspense>}
      <ProjectSheet target={projectSheet} onClose={() => setProjectSheet(null)} />

      {/* The same sidebar, as a page. One list of destinations, not two that
          have to be kept in step. */}
      <Overlay
        open={browseOpen}
        onClose={() => setBrowseOpen(false)}
        label={t('nav.browse')}
        size="full"
      >
        <div className="browse">
          <div className="browse-head">
            <strong>{t('nav.browse')}</strong>
            <button
              className="iconbtn"
              aria-label={t('common.close')}
              onClick={() => setBrowseOpen(false)}
            >
              <Icon name="close" />
            </button>
          </div>
          <Sidebar
            route={liveRoute}
                variant="sheet"
            onAddTask={() => { setBrowseOpen(false); addTask(); }}
            onSearch={() => { setBrowseOpen(false); setSearchOpen(true); }}
            onIssues={() => { setBrowseOpen(false); setIssuesOpen(true); }}
            onProjectSheet={(target) => { setBrowseOpen(false); setProjectSheet(target); }}
            issuesCount={conflictCount}
          />
        </div>
      </Overlay>
      {unestimatedOpen && <Suspense fallback={null}><Unestimated
        open={unestimatedOpen}
        onClose={() => { setUnestimatedOpen(false); setUnestimatedFor(null); }}
        items={unestimatedItems}
        onOpen={openTask}
      /></Suspense>}
      <BulkBar />
      {/* Where the sidebar's line cannot be seen, the new version is announced on its own. */}
      {(phone || sidebarCollapsed) && <UpdateCard floating />}
      <InstallPrompt />

      {insightsUsed.current && <Suspense fallback={null}><InsightsPanel
        /* The Inbox is a project too, and gets the same totals as one (#239). */
        projectId={insightsProject}
        viewKey={insightsProject ? undefined : route.view === 'label' ? `label:${route.id}` : route.view === 'filter' ? `filter:${route.id}` : route.view}
        open={insightsOpen}
        onClose={() => setInsightsOpen(false)}
        contextLabel={contextLabel}
        items={insightsProject ? rootItems(openItems(snapshot)).filter((item) => item.project_id === insightsProject) : contextItems}
        onOpenTask={openTask}
      /></Suspense>}
    </div>
  );
}
