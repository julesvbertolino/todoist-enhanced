import type { Locale } from '@/i18n';
import { defaultViewNames } from '@/i18n/viewNames';
import { DEFAULT_COMPLETION_CHOICE, isCompletionChoice, type CompletionChoice } from '@/lib/completionSound';
import type { EstimateStorage, ViewId } from '@/domain/types';
import { DEFAULT_MONTH_LABEL, DEFAULT_WEEK_LABEL, defaultViewPrefs, type ViewPrefs } from '@/domain/types';
import { defaultConflictSettings, type ConflictSettings } from '@/domain/conflicts';
import { defaultCapacity, type DailyCapacity } from '@/domain/load';
import { DATE_FORMATS, type DateFormat } from '@/domain/dates';
import { DEFAULT_DUST_MONTHS, isDustMonths, type DustMonths } from '@/domain/views';
import { defaultSidebarNav, readSidebarNav, type SidebarNav } from '@/domain/sidebar';
import { MAIN_VIEW, isViewKey, readProjectViews, readStringMap, type ProjectViews } from '@/domain/projectViews';
import {
  defaultDetailOrder, defaultTaskFields, readDetailOrder, readTaskFields, type DetailChip, type TaskFields,
} from '@/domain/taskDetails';

/**
 * The Todoist task that held the settings up to 1.12.
 *
 * Still recognised so an account that has one is moved over to the comment
 * (and the task removed), and so it is never drawn in a list meanwhile.
 */
export const PREFERENCES_TASK_CONTENT = '* Enhanced for Todoist settings';

/**
 * The first line of the Inbox comment that holds the settings.
 *
 * A comment on the Inbox rather than a task in it: it follows the account to
 * every browser, but it is not a task — it is not in the Inbox count, in
 * Todoist's search, in filters, or in the way of an empty Inbox.
 */
export const SETTINGS_COMMENT_MARKER = 'Enhanced for Todoist · settings (edited by the app, please leave as is)';

/**
 * What a project's Display control shares across devices: list or board,
 * grouping, sorting, and whether subtasks and completed tasks show. The
 * filters (priorities, tags, estimates…) are a look at the moment and stay
 * where they were set.
 */
export interface SyncedView {
  mode: ViewPrefs['mode'];
  group: ViewPrefs['group'];
  sort: ViewPrefs['sort'];
  showSubtasks: boolean;
  showCompleted: boolean;
  calendar?: ViewPrefs['calendar'];
  matrix?: ViewPrefs['matrix'];
  /**
   * Only on a saved view of a project (#333): its filters are what it is for,
   * so they go with it. The project's own first view keeps them on the device.
   */
  filters?: ViewPrefs['filters'];
  /* A `wide` written by a 1.x build is still in some comments and is ignored:
     a board is always the width of the page now. */
}

/**
 * The preferences that follow the account.
 *
 * Everything in the Settings panel — the general ones, the matrix, the look
 * (accent, theme, density) — and part of each project's Display control (see
 * SyncedView), and of every other page that has one: a tag, a filter,
 * Upcoming. Without them a sort chosen on a tag page was gone after signing out
 * and back in. Not whether the sidebar is folded, which is a matter of the
 * window in front of you.
 */
export type SyncedPreferences = Omit<Preferences, 'sidebarCollapsed' | 'activeViews' | 'views'> & {
  views: Record<string, SyncedView>;
};

export function syncedPreferences(prefs: Preferences): SyncedPreferences {
  const { sidebarCollapsed: _folded, activeViews: _open, views, projectViews, ...rest } = prefs;
  /* Sorted, so two devices holding the same settings write the same text
     and never take turns rewriting the comment. */
  const projectViews_ = Object.entries(views)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, view]): [string, SyncedView] => [key, {
      mode: view.mode,
      ...(view.calendar ? { calendar: view.calendar } : {}),
      ...(view.matrix ? { matrix: view.matrix } : {}),
      group: view.group,
      sort: view.sort,
      showSubtasks: view.filters.showSubtasks,
      showCompleted: view.filters.showCompleted,
      ...(isViewKey(key) ? { filters: view.filters } : {}),
    }]);
  const sortedViews = Object.fromEntries(Object.entries(projectViews).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return { ...rest, projectViews: sortedViews, views: Object.fromEntries(projectViews_) };
}

// Keep the margin below Todoist's 15,000 characters. Truncating a v2
// comment would reset the omitted views on every other device.
export const SETTINGS_BUDGET = 13_000;
export const SETTINGS_WARNING = 12_000;
type StoredView = Omit<Partial<SyncedView>, 'filters'> & { filters?: Partial<ViewPrefs['filters']> };
type StoredSettings = Omit<Partial<SyncedPreferences>, 'views'> & {
  views?: Record<string, StoredView>;
  savedAt?: number;
  v?: number;
};

function differences<T extends object>(value: T, defaults: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([key, part]) =>
    part !== defaults[key as keyof T] && canonical(part) !== canonical(defaults[key as keyof T]))) as Partial<T>;
}

// v2 omissions follow future defaults. Older clients keep their local
// values instead, so a reset may only reach them after they upgrade.
function compactPreferences(prefs: Preferences): StoredSettings {
  const { views, projectViews, ...general } = syncedPreferences(prefs);
  // A fixed baseline lets an English account override a French browser.
  const stored: StoredSettings = { ...differences(general, defaultPreferences('en')), v: 2 };
  for (const [key, { filters, ...display }] of Object.entries(views)) {
    const { filters: base, mode, group, sort } = defaultViewPrefs(key);
    const delta: StoredView = differences(display, {
      mode, group, sort, showCompleted: base.showCompleted, showSubtasks: base.showSubtasks,
    });
    if (filters) {
      const { showCompleted: _done, showSubtasks: _sub, ...changed } = differences(filters, base);
      if (Object.keys(changed).length) delta.filters = changed;
    }
    if (Object.keys(delta).length) (stored.views ??= {})[key] = delta;
  }
  for (const [id, project] of Object.entries(projectViews)) {
    const [tab] = project.tabs;
    if (project.tabs.length === 1 && tab.id === MAIN_VIEW && tab.name === defaultViewNames[prefs.locale]) continue;
    (stored.projectViews ??= {})[id] = project;
  }
  return stored;
}

export const settingsKey = (prefs: Preferences): string => canonical(compactPreferences(prefs));

export function settingsCommentContent(prefs: Preferences, savedAt = Date.now()): string {
  return SETTINGS_COMMENT_MARKER + '\n\n' + canonical({ ...compactPreferences(prefs), savedAt });
}

/** The settings a comment carries, with their stamp, or null if it is not ours. */
export function readSettingsComment(
  content: string,
): StoredSettings | null {
  if (!content.startsWith(SETTINGS_COMMENT_MARKER)) return null;
  const json = content.slice(SETTINGS_COMMENT_MARKER.length).trim();
  try {
    const value = JSON.parse(json);
    // A newer schema may encode fields this client would otherwise reset.
    if (value?.v !== undefined && value.v !== 1 && value.v !== 2) return null;
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Whether a comment already says what these preferences would write, stamp
 * aside — so nothing is sent when nothing changed.
 */
export function settingsCommentMatches(content: string, prefs: Preferences): boolean {
  const stored = readSettingsComment(content);
  if (!stored) return false;
  // A 2.48 client can carry v through while writing full settings.
  // Normalise both forms so mixed versions never rewrite for format alone.
  return settingsKey(mergeSynced(defaultPreferences('en'), stored, 'en')) === settingsKey(prefs);
}

/* Key order says nothing: a version that knows a setting and one that only
   carries it along put it in different places, and must not rewrite for that. */
const canonical = (value: unknown) => JSON.stringify(value, (_key, part) => part && typeof part === 'object' && !Array.isArray(part)
  ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)))
  : part);

/**
 * Settings from the account laid over the ones on this device: the device
 * keeps what does not travel (the folded sidebar), the account decides the rest.
 */
export function mergeSynced(
  local: Preferences,
  remote: StoredSettings,
  locale: Locale,
): Preferences {
  const { views: remoteViews, savedAt: _stamp, v, ...changes } = remote;
  const compact = (v ?? 1) >= 2;
  const settings = compact ? { ...defaultPreferences('en'), ...changes } : changes;
  const legacyMatrixHorizon = settings.eisenhowerHorizon ?? (settings.eisenhowerEnabled
    ? (settings.eisenhowerShowFuture ? 'all' : 'today') : local.eisenhowerHorizon);
  const hydrated = hydratePreferences({ ...local, ...settings, eisenhowerHorizon: legacyMatrixHorizon, views: undefined, estimateStorage: settings.estimateStorage ?? null }, locale);
  const views = { ...local.views };
  // Reset only shared fields. Table widths and ordinary page filters stay local.
  if (compact) {
    for (const [key, view] of Object.entries(views)) {
      const base = defaultViewPrefs(key);
      views[key] = {
        ...view, ...base, calendar: undefined, matrix: undefined,
        filters: isViewKey(key) ? base.filters : {
          ...view.filters, showCompleted: base.filters.showCompleted, showSubtasks: base.filters.showSubtasks,
        },
      };
    }
  }
  for (const [key, shared] of Object.entries(remoteViews ?? {})) {
    if (!shared) continue;
    const mine = views[key] ?? defaultViewPrefs(key);
    views[key] = {
      ...mine,
      mode: knownMode(shared.mode, mine.mode),
      calendar: shared.calendar ?? mine.calendar,
      matrix: shared.matrix ?? mine.matrix,
      group: shared.group ?? mine.group,
      sort: shared.sort ?? mine.sort,
      filters: {
        ...mine.filters,
        ...(shared.filters ?? {}),
        showSubtasks: shared.showSubtasks ?? mine.filters.showSubtasks,
        showCompleted: shared.showCompleted ?? mine.filters.showCompleted,
      },
    };
  }
  return { ...hydrated, sidebarCollapsed: local.sidebarCollapsed, activeViews: local.activeViews, views };
}

/** The views that make sense as a landing page: no view that needs an id. */
export const HOME_VIEWS = [
  'week', 'today', 'inbox', 'upcoming', 'someday', 'matrix', 'dashboard', 'insights', 'labels',
] as const satisfies readonly ViewId[];

export type HomeView = (typeof HOME_VIEWS)[number];

/** Where the app opens when the chosen homepage is a view that is switched off. */
export const FALLBACK_HOME: HomeView = 'week';

/**
 * Light, dark, or whatever the device is set to.
 *
 * "system" is a standing instruction rather than a value: the app resolves it
 * against the device every time the device changes its mind, which is why the
 * concrete scheme is never what gets stored here.
 */
export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const isTheme = (value: unknown): value is Theme =>
  typeof value === 'string' && (THEMES as readonly string[]).includes(value);

/**
 * Which dark: the classic charcoal, or pure black for OLED screens (#346).
 * Only read while the resolved scheme is dark, including when "system" lands there.
 */
export const DARK_STYLES = ['classic', 'amoled'] as const;
export type DarkStyle = (typeof DARK_STYLES)[number];

export const isDarkStyle = (value: unknown): value is DarkStyle =>
  typeof value === 'string' && (DARK_STYLES as readonly string[]).includes(value);

/**
 * The brand colour.
 *
 * A name, not a hex value: a theme is a family of nine tokens in two schemes,
 * and the stylesheet is the only thing that should know what any of them are.
 */
export const ACCENTS = [
  'red', 'orange', 'amber', 'green', 'teal', 'blue', 'indigo', 'purple', 'pink',
  'cocoa', 'graphite',
] as const;
export type Accent = (typeof ACCENTS)[number] | 'custom';

export const isAccent = (value: unknown): value is Accent =>
  typeof value === 'string'
  && (value === 'custom' || (ACCENTS as readonly string[]).includes(value));

/**
 * How the app is framed (v2).
 *
 * 'sidebar-float': the page fills the window and the sidebar is a rounded card
 * above it. 'page-float': the window background carries the sidebar and the
 * page is the rounded card laid on it. Two ways to draw the same navigation,
 * so both are offered rather than one being guessed at.
 */
export const LAYOUTS = ['sidebar-float', 'page-float'] as const;
export type Layout = (typeof LAYOUTS)[number];

export const isLayout = (value: unknown): value is Layout =>
  typeof value === 'string' && (LAYOUTS as readonly string[]).includes(value);

/**
 * What sits behind the frame: neutral grey, or a gradient drawn from the
 * accent. Only visible where the layout leaves background showing.
 */
export const BACKGROUNDS = ['neutral', 'colored'] as const;
export type Background = (typeof BACKGROUNDS)[number];

export const isBackground = (value: unknown): value is Background =>
  typeof value === 'string' && (BACKGROUNDS as readonly string[]).includes(value);

/**
 * Where an opened task appears: a window over the list, or a panel on the
 * right that takes the shape of the other right-hand panels. A matter of
 * taste rather than of the device, so it travels with the account.
 */
export const TASK_OPENS = ['window', 'panel'] as const;
export type TaskOpen = (typeof TASK_OPENS)[number];

export const isTaskOpen = (value: unknown): value is TaskOpen =>
  typeof value === 'string' && (TASK_OPENS as readonly string[]).includes(value);

/** A hex colour, as typed or picked. Only the hue and saturation are used. */
export const isHexColour = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export const isHomeView = (value: unknown): value is HomeView =>
  typeof value === 'string' && (HOME_VIEWS as readonly string[]).includes(value);

/**
 * How the week is split in the sidebar.
 *
 * 'unified' is the product's own answer: one page holding today and the rest of
 * the week, because deciding what today is means seeing what the week still
 * owes. Some people want the older separation back, and there are two honest
 * ways to draw it — a week that excludes today, or a week that still contains
 * it — so both are offered rather than one being guessed at.
 */
export const WEEK_LAYOUTS = ['unified', 'split'] as const;
export type WeekLayout = (typeof WEEK_LAYOUTS)[number];

export const MATRIX_LAYOUTS = ['list', 'matrix'] as const;
export type MatrixLayout = (typeof MATRIX_LAYOUTS)[number];

/** Each rule reads the date and the deadline alike: either one can make a task urgent (#329). */
export const EISENHOWER_URGENCY_RULES = [
  'overdue', 'today', 'tomorrow', 'after-tomorrow', 'next-seven', 'week',
] as const;
export type EisenhowerUrgencyRule = (typeof EISENHOWER_URGENCY_RULES)[number];

export const MATRIX_HORIZONS = ['today', 'tomorrow', 'week', 'seven', 'month', 'all'] as const;
export type MatrixHorizon = (typeof MATRIX_HORIZONS)[number];

export const EISENHOWER_PRIORITIES = [1, 2, 3, 4] as const;
export type EisenhowerPriority = (typeof EISENHOWER_PRIORITIES)[number];

export const isMatrixLayout = (value: unknown): value is MatrixLayout =>
  typeof value === 'string' && (MATRIX_LAYOUTS as readonly string[]).includes(value);

const isEisenhowerUrgencyRule = (value: unknown): value is EisenhowerUrgencyRule =>
  typeof value === 'string'
  && (EISENHOWER_URGENCY_RULES as readonly string[]).includes(value);

const isEisenhowerPriority = (value: unknown): value is EisenhowerPriority =>
  typeof value === 'number'
  && (EISENHOWER_PRIORITIES as readonly number[]).includes(value);

export const isWeekLayout = (value: unknown): value is WeekLayout =>
  typeof value === 'string' && (WEEK_LAYOUTS as readonly string[]).includes(value);

/** Everything the user can tune. Stored on the device, never on a server. */
export interface Preferences {
  /** Days on which the voluntary survey invitation was eligible, at most three. */
  surveyVisitDays: string[];
  /** A permanent, account-synchronised refusal of the automatic invitation. */
  surveyDismissed: boolean;
  locale: Locale;
  /** Null means this account has not yet chosen; reads and writes default to tags. */
  estimateStorage: EstimateStorage | null;
  /** Where the app opens when no destination is in the address bar. */
  homepage: HomeView;
  /**
   * Reads a date out of a task's name as you type it.
   *
   * Only the date: `#project`, `p1` and `@tag` are explicit syntax the user
   * typed on purpose, and they keep working whatever this is set to.
   */
  naturalDates: boolean;
  hour12: boolean;
  /** The order the parts of a written-out date appear in. */
  dateFormat: DateFormat;
  dailyCapacity: DailyCapacity;
  weeklyCapacityOverride: number | null;
  showQuickGroup: boolean;
  quickThreshold: number;
  /** Lists take the whole page, on every page at once (#403). Display's Full width switch writes it. */
  listFullWidth: boolean;
  /** The sound that plays when a task is ticked off, or none (#282). */
  completionSoundChoice: CompletionChoice;
  /** The Gathering dust group at the top of Someday (#161). */
  showDustGroup: boolean;
  /** How many months a task sits in Someday before it is said to gather dust. */
  dustAfterMonths: DustMonths;
  conflicts: ConflictSettings;
  sidebarCollapsed: boolean;
  /** The colour scheme; "system" follows the device. */
  theme: Theme;
  /** Classic dark or pure black, whenever the scheme is dark. */
  darkStyle: DarkStyle;
  /** The brand colour. Every accent exists in both schemes. */
  accent: Accent;
  /** How the app is framed: a floating sidebar or a floating page. */
  layout: Layout;
  /** Neutral grey or a gradient of the accent behind the frame. */
  background: Background;
  /** Whether an opened task is a window over the list or a panel beside it. */
  taskOpen: TaskOpen;
  /** Which entries the sidebar lists, in what order (domain/sidebar). */
  sidebarNav: SidebarNav;
  /** The search field at the top of the sidebar. ⌘K opens search either way. */
  sidebarSearch: boolean;
  sidebarAccountPosition: 'top' | 'bottom';
  /** The numbers beside each list. */
  sidebarCounts: boolean;
  /** The Pomodoro timer is on: its buttons, its full screen and its question. Off hides all of it, for someone who times their work elsewhere. */
  pomodoroEnabled: boolean;
  /** What a Pomodoro session shows when it starts: the toolbar's timer, or the full screen. */
  pomodoroDisplay: 'discreet' | 'fullscreen';
  /** The choice above was offered, in the setup or after What's new. */
  pomodoroAsked: boolean;
  /** What a task row shows, for every list (domain/taskDetails). */
  taskFields: TaskFields;
  /** The order of the chips beneath a task's title. */
  detailOrder: DetailChip[];
  /**
   * The order the dashboard's cards are drawn in (#172): names of cards, from
   * domain/dashboard. Empty is the default order, and a list that mentions
   * only some cards or some that no longer exist is read by resolveDashboardOrder.
   */
  dashboardOrder: string[];
  /**
   * The colour behind `accent: 'custom'`.
   *
   * Kept even while a named accent is selected, so going back to Custom
   * returns to the colour that was chosen rather than to a default.
   */
  accentCustom: string;
  /** Filters, grouping, sorting and mode are remembered per view. */
  views: Record<string, ViewPrefs>;
  /**
   * The saved views of each project (#333): their names and order. What a view
   * shows is in `views`, under the key `viewKeyOf` gives it.
   */
  projectViews: Record<string, ProjectViews>;
  /** The view each project was last opened on, on this device (not shared). */
  activeViews: Record<string, string>;
  upcomingHorizonDays: number;
  /** Whether Today has a page of its own beside My week. */
  weekLayout: WeekLayout;
  /**
   * The tag that means "anytime this week".
   *
   * A board that already says `this_week` should not have to be relabelled to
   * use this app. Anything else the product reads — `quick`, `est-*` — is
   * either rare enough or structural enough not to need the same courtesy.
   */
  weekLabel: string;
  /** The tag that means "for this month, no day yet". `thismonth` unless changed (#475). */
  monthLabel: string;
  /**
   * How long a project may go untouched before the weekly review mentions it.
   *
   * Fourteen days is a fair default and a poor constant: on a fast-moving board
   * it is permanent noise, and on a slow one the warning never arrives at all.
   * Either way the step gets ignored after three passes, which is worse than
   * not asking.
   */
  quietAfterDays: number;
  /** Sections stay out of the global palette until explicitly requested. */
  includeSectionsInSearch: boolean;
  /** The Matrix is an optional decision lens, never a default data mutation. */
  eisenhowerEnabled: boolean;
  /** The Matrix remembers its own presentation independently of task views. */
  eisenhowerLayout: MatrixLayout;
  /** Independent date/week buckets that count as urgent. */
  eisenhowerUrgent: EisenhowerUrgencyRule[];
  /** Displayed Todoist priorities that count as important. */
  eisenhowerImportant: EisenhowerPriority[];
  /** Whether tasks dated after today are included in the matrix. */
  eisenhowerShowFuture: boolean;
  eisenhowerHorizon: MatrixHorizon;
  /** Whether the undated Someday backlog is included in the matrix. */
  eisenhowerIncludeSomeday: boolean;
  /** Narrows the matrix to one workspace's projects; null is every workspace. */
  eisenhowerWorkspace: string | null;
  /**
   * The account has been through the first run (walkthrough finished or
   * skipped). Kept with the settings so a second browser does not ask again;
   * the device also remembers it on its own (domain/onboarding.ts).
   */
  onboarded: boolean;
  /**
   * The 2.0 setup (look, sidebar, what a task shows) has been through. Asked
   * of every account once, including those that were set up long before it.
   */
  setupDone: boolean;
  /** The order of the project groups in the sidebar: 'personal' and workspace ids. Empty is Todoist's. */
  workspaceOrder: string[];
  /** Whether a release that brings something new says so once, after the update (#115). */
  whatsNew: boolean;
  /** Offer the annual recap from 7 December to 7 January. */
  yearlyRecap: boolean;
  /** Last annual recap announcement dismissed or opened. */
  seenYearlyRecap: number | null;
  /** The quarterly recap (#638): announced in the first week of a quarter. */
  quarterlyRecap: boolean;
  seenQuarterlyRecap: string | null;
  /** The account has been asked which recaps it wants (#444). */
  recapChoiceSeen: boolean;
  /**
   * The last version whose "What's new" was shown or skipped. Null on an
   * account that has not been past one yet.
   */
  seenVersion: string | null;
  /** The one-time note for Todoist's own people has been shown to this account. */
  hireNoteSeen: boolean;
}

export const defaultPreferences = (locale: Locale): Preferences => ({
  surveyVisitDays: [],
  surveyDismissed: false,
  locale,
  estimateStorage: null,
  homepage: 'week',
  naturalDates: true,
  hour12: false,
  dateFormat: 'dmy',
  dailyCapacity: defaultCapacity(),
  weeklyCapacityOverride: null,
  showQuickGroup: true,
  quickThreshold: 5,
  listFullWidth: false,
  completionSoundChoice: DEFAULT_COMPLETION_CHOICE,
  showDustGroup: true,
  dustAfterMonths: DEFAULT_DUST_MONTHS,
  conflicts: defaultConflictSettings(),
  sidebarCollapsed: false,
  theme: 'system',
  darkStyle: 'classic',
  accent: 'red',
  layout: 'page-float',
  background: 'neutral',
  taskOpen: 'window',
  sidebarNav: defaultSidebarNav(),
  sidebarSearch: true,
  sidebarAccountPosition: 'bottom',
  sidebarCounts: true,
  pomodoroEnabled: true,
  pomodoroDisplay: 'discreet',
  pomodoroAsked: false,
  taskFields: defaultTaskFields(),
  detailOrder: defaultDetailOrder(),
  dashboardOrder: [],
  accentCustom: '#d1453b',
  views: {},
  projectViews: {},
  activeViews: {},
  upcomingHorizonDays: 7,
  weekLayout: 'unified',
  weekLabel: DEFAULT_WEEK_LABEL,
  monthLabel: DEFAULT_MONTH_LABEL,
  quietAfterDays: 14,
  includeSectionsInSearch: true,
  eisenhowerEnabled: false,
  eisenhowerLayout: 'matrix',
  eisenhowerUrgent: ['overdue', 'today'],
  eisenhowerImportant: [1, 2],
  eisenhowerShowFuture: false,
  eisenhowerHorizon: 'week',
  eisenhowerIncludeSomeday: false,
  eisenhowerWorkspace: null,
  onboarded: false,
  setupDone: false,
  workspaceOrder: [],
  whatsNew: true,
  yearlyRecap: true,
  seenYearlyRecap: null,
  quarterlyRecap: false,
  seenQuarterlyRecap: null,
  recapChoiceSeen: false,
  seenVersion: null,
  hireNoteSeen: false,
});

/**
 * Reads the preferences for one view, falling back to the defaults.
 *
 * The defaults are the view's own: what a page opens grouped by depends on
 * what the page is, so the key goes with the question.
 */
const viewCache = new WeakMap<Preferences, Map<string, ViewPrefs>>();
/** The layouts that exist. A stored one that no longer does (the Timeline of 2.47 staging) reads as the list. */
const KNOWN_MODES: ReadonlySet<string> = new Set(['list', 'board', 'focus', 'calendar', 'table', 'matrix']);
const knownMode = (mode: unknown, fallback: ViewPrefs['mode']): ViewPrefs['mode'] =>
  typeof mode === 'string' && KNOWN_MODES.has(mode) ? mode as ViewPrefs['mode'] : fallback;
export const viewPrefs = (prefs: Preferences, viewKey: string): ViewPrefs => {
  let views = viewCache.get(prefs);
  if (!views) { views = new Map(); viewCache.set(prefs, views); }
  const cached = views.get(viewKey);
  if (cached) return cached;
  const base = defaultViewPrefs(viewKey);
  const saved = prefs.views[viewKey];
  const merged = saved
    ? { ...base, ...saved, mode: knownMode(saved.mode, base.mode), filters: { ...base.filters, ...saved.filters } }
    : base;
  /* One setting for every page: a switch set on one list is the others' too (#403). */
  const value = merged.fullWidth === prefs.listFullWidth ? merged : { ...merged, fullWidth: prefs.listFullWidth };
  views.set(viewKey, value);
  return value;
};

/**
 * Merges stored preferences over the defaults so a version that adds a new
 * setting does not lose the user's existing choices or crash on a missing key.
 */
export function hydratePreferences(stored: unknown, locale: Locale): Preferences {
  const base = defaultPreferences(locale);
  if (!stored || typeof stored !== 'object') return base;
  const s = stored as Partial<Preferences>;
  const storedWeekLayout = (stored as Record<string, unknown>).weekLayout;
  return {
    ...base,
    ...s,
    estimateStorage: s.estimateStorage === 'tag' || s.estimateStorage === 'duration' ? s.estimateStorage : null,
    dailyCapacity: Array.isArray(s.dailyCapacity) && s.dailyCapacity.length === 7
      ? (s.dailyCapacity as DailyCapacity)
      : base.dailyCapacity,
    quickThreshold: typeof s.quickThreshold === 'number' && Number.isInteger(s.quickThreshold) && s.quickThreshold >= 1 && s.quickThreshold <= 1440 ? s.quickThreshold : 5,
    conflicts: { ...base.conflicts, ...(s.conflicts ?? {}) },
    // A homepage stored by an older build may name a view that no longer exists.
    homepage: isHomeView(s.homepage) ? s.homepage : base.homepage,
    theme: isTheme(s.theme) ? s.theme : base.theme,
    darkStyle: isDarkStyle(s.darkStyle) ? s.darkStyle : base.darkStyle,
    accent: isAccent(s.accent) ? s.accent : base.accent,
    // Settings written by a 1.x build have neither: they get the defaults.
    layout: isLayout(s.layout) ? s.layout : base.layout,
    background: isBackground(s.background) ? s.background : base.background,
    taskOpen: isTaskOpen(s.taskOpen) ? s.taskOpen : base.taskOpen,
    sidebarNav: readSidebarNav(s.sidebarNav),
    sidebarSearch: s.sidebarSearch !== false,
    sidebarAccountPosition: s.sidebarAccountPosition === 'top' ? 'top' : 'bottom',
    sidebarCounts: s.sidebarCounts !== false,
    pomodoroEnabled: s.pomodoroEnabled !== false,
    pomodoroDisplay: s.pomodoroDisplay === 'fullscreen' ? 'fullscreen' : 'discreet',
    pomodoroAsked: s.pomodoroAsked === true,
    taskFields: readTaskFields(s.taskFields),
    detailOrder: readDetailOrder(s.detailOrder),
    dashboardOrder: Array.isArray(s.dashboardOrder)
      ? s.dashboardOrder.filter((id): id is string => typeof id === 'string')
      : [],
    accentCustom: isHexColour(s.accentCustom) ? s.accentCustom : base.accentCustom,
    dateFormat: (DATE_FORMATS as readonly string[]).includes(s.dateFormat as string)
      ? (s.dateFormat as DateFormat)
      : base.dateFormat,
    weekLayout: storedWeekLayout === 'splitWithToday'
      ? 'split'
      : isWeekLayout(s.weekLayout) ? s.weekLayout : base.weekLayout,
    weekLabel: typeof s.weekLabel === 'string' && s.weekLabel.trim()
      ? s.weekLabel.trim()
      : base.weekLabel,
    monthLabel: typeof s.monthLabel === 'string' && s.monthLabel.trim()
      ? s.monthLabel.trim()
      : base.monthLabel,
    quietAfterDays: Number.isFinite(s.quietAfterDays) && (s.quietAfterDays as number) > 0
      ? Math.round(s.quietAfterDays as number)
      : base.quietAfterDays,
    includeSectionsInSearch: s.includeSectionsInSearch !== false,
    eisenhowerEnabled: s.eisenhowerEnabled === true,
    eisenhowerLayout: isMatrixLayout(s.eisenhowerLayout)
      ? s.eisenhowerLayout
      : base.eisenhowerLayout,
    eisenhowerUrgent: Array.isArray(s.eisenhowerUrgent)
      ? s.eisenhowerUrgent.filter(isEisenhowerUrgencyRule)
      : base.eisenhowerUrgent,
    eisenhowerImportant: Array.isArray(s.eisenhowerImportant)
      ? s.eisenhowerImportant.filter(isEisenhowerPriority)
      : base.eisenhowerImportant,
    eisenhowerShowFuture: s.eisenhowerShowFuture === true,
    eisenhowerHorizon: MATRIX_HORIZONS.includes(s.eisenhowerHorizon as MatrixHorizon)
      ? s.eisenhowerHorizon as MatrixHorizon
      : s.eisenhowerEnabled ? (s.eisenhowerShowFuture ? 'all' : 'today') : base.eisenhowerHorizon,
    eisenhowerIncludeSomeday: s.eisenhowerIncludeSomeday === true,
    eisenhowerWorkspace: typeof s.eisenhowerWorkspace === 'string' ? s.eisenhowerWorkspace : null,
    showDustGroup: s.showDustGroup !== false,
    /* Before it was global, each page kept its own: one already on stays on. */
    listFullWidth: typeof s.listFullWidth === 'boolean' ? s.listFullWidth : Object.values(s.views ?? {}).some((view) => view?.fullWidth === true),
    completionSoundChoice: isCompletionChoice(s.completionSoundChoice) ? s.completionSoundChoice : base.completionSoundChoice,
    // Only the delays the Settings offers: anything else reads as the default.
    dustAfterMonths: isDustMonths(s.dustAfterMonths) ? s.dustAfterMonths : base.dustAfterMonths,
    onboarded: s.onboarded === true,
    surveyVisitDays: Array.isArray(s.surveyVisitDays) ? [...new Set(s.surveyVisitDays.filter((day): day is string => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)))].sort().slice(-3) : [],
    surveyDismissed: s.surveyDismissed === true,
    setupDone: s.setupDone === true,
    workspaceOrder: Array.isArray(s.workspaceOrder)
      ? s.workspaceOrder.filter((id): id is string => typeof id === 'string')
      : [],
    whatsNew: s.whatsNew !== false,
    yearlyRecap: s.yearlyRecap !== false,
    quarterlyRecap: s.quarterlyRecap === true,
    recapChoiceSeen: s.recapChoiceSeen === true,
    seenQuarterlyRecap: typeof s.seenQuarterlyRecap === 'string' && /^\d{4}-Q[1-4]$/.test(s.seenQuarterlyRecap) ? s.seenQuarterlyRecap : null,
    seenYearlyRecap: typeof s.seenYearlyRecap === 'number' && Number.isInteger(s.seenYearlyRecap) && s.seenYearlyRecap >= 2000 && s.seenYearlyRecap <= 9999 ? s.seenYearlyRecap : null,
    seenVersion: typeof s.seenVersion === 'string' && /^\d+\.\d+\.\d+$/.test(s.seenVersion)
      ? s.seenVersion
      : null,
    hireNoteSeen: s.hireNoteSeen === true,
    views: s.views ?? {},
    projectViews: readProjectViews(s.projectViews),
    activeViews: readStringMap(s.activeViews),
  };
}
