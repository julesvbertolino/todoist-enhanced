import { format } from 'date-fns';
import { accountStart, annualWrapped, comparisonStart, goalDays, periodBounds, previousPeriod, quarterComparisonStart, sameDateIn } from '@/domain/wrapped';
import { shares } from './markup';
import { karmaStanding } from '@/domain/karma';
import { plainTitle } from '@/domain/markdown';
import { colorValue } from '@/domain/colors';
import { toDisplayPriority, type CompletedItem, type Project, type Snapshot } from '@/domain/types';
import type { RecapView } from './story';

/** A streak as Todoist's productivity stats give it; `count` leaves out the days the goal ignores. */
export interface RawStreak { count?: number; start?: string | null; end?: string | null }

export interface Productivity {
  goals?: {
    daily_goal?: number;
    /** Weekdays left out of the daily goal, 0 (Sunday) to 6. */
    ignore_days?: number[];
    max_daily_streak?: RawStreak;
    current_daily_streak?: RawStreak;
    last_daily_streak?: RawStreak;
  };
}

export interface ViewArgs {
  current: CompletedItem[];
  previous: CompletedItem[] | null;
  snapshot: Snapshot;
  /** Only this person's completions count; undefined in the demo. */
  personId?: string;
  year: number;
  /** A quarter of that year (1 to 4) instead of the whole of it. */
  quarter?: number | null;
  /** Today, when the year is not over. */
  through: Date | null;
  productivity: Productivity | null;
  /** Projects archived since, read only when a completion is in a project the snapshot does not have. */
  archivedProjects?: Record<string, Pick<Project, 'id' | 'name' | 'color'>> | null;
  rankName: (key: string) => string;
  user: { first: string; avatar: string | null };
  site: string;
}

/** A few real titles, spread across the year, to sit behind the numbers. */
function scenery(items: CompletedItem[]): RecapView['scene'] {
  const seen = new Set<string>();
  const out: RecapView['scene'] = [];
  const step = Math.max(1, Math.floor(items.length / 120));
  for (let i = 0; i < items.length && out.length < 60; i += step) {
    const title = plainTitle(items[i].content).trim();
    if (!title || seen.has(title)) continue;
    seen.add(title);
    out.push({ title, priority: items[i].priority ?? 1 });
  }
  return out.length ? out : [{ title: '…', priority: 1 }];
}

/**
 * "Around 3 a day", the way a person would say it: a whole number from one a
 * day, and one significant digit below, so 100 tasks in a year is 0.3 a day
 * and never rounded up to one.
 */
export function roughPerDay(total: number, days: number, locale: string): string {
  const average = total / Math.max(1, days);
  return average >= 1
    ? new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(average))
    : new Intl.NumberFormat(locale, { maximumSignificantDigits: 1 }).format(average);
}

/**
 * The goal streak the recap tells: the longest of the streaks Todoist reports
 * (its longest ever, its current one and the one before) that was running at
 * some point of the year, with its true length and dates, even when it began
 * years before. Todoist does not list the other streaks of the year, so when
 * its longest ever is from an earlier year, the card says which one it shows.
 */
export function goalStreakOf(goals: Productivity['goals'] | undefined, year: number, through: Date | null, within?: [Date, Date]): { count: number; start: string; end: string; which: 'max' | 'current' | 'last' } | null {
  const first = within ? format(within[0], 'yyyy-MM-dd') : `${year}-01-01`;
  const last = within ? format(new Date(within[1].getTime() - 1), 'yyyy-MM-dd')
    : through && through.getFullYear() === year ? format(through, 'yyyy-MM-dd') : `${year}-12-31`;
  const candidates = (['max', 'current', 'last'] as const).map((which) => {
    const raw = goals?.[`${which}_daily_streak`];
    /* Only the date matters; a timestamp from the API must not break the slides. */
    const start = raw?.start?.slice(0, 10);
    const end = raw?.end?.slice(0, 10);
    return typeof raw?.count === 'number' && raw.count > 1 && start && end && /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end) && start <= end
      ? { count: raw.count, start, end, which } : null;
  }).filter((streak): streak is NonNullable<typeof streak> => !!streak && streak.end >= first && streak.start <= last);
  // The longest; on a tie the longest ever first, so the card can say "longest".
  return candidates.reduce<(typeof candidates)[number] | null>((best, streak) => !best || streak.count > best.count ? streak : best, null);
}

/**
 * At most one completion in a hundred without a detail (a task deleted since)
 * moves no share drawn by more than a point: the share is then told over the
 * completions that have it. Beyond that, the chart is left out.
 */
const mostlyKnown = (items: CompletedItem[], known: (item: CompletedItem) => boolean) =>
  items.filter((item) => !known(item)).length <= items.length / 100;

/**
 * Everything the slides say, from what was read.
 *
 * A year in progress is compared with the same dates of the year before, so
 * that "more than last year" is never a part of a year against a whole one.
 */
export function buildRecapView(a: ViewArgs): { view: RecapView; excluded: number } {
  const joined = accountStart(a.snapshot.user);
  const quarter = a.quarter ?? null;
  /* A project archived since keeps its name and its place in the ranking; a live project wins over an archived copy. */
  const snapshot = a.archivedProjects ? { ...a.snapshot, projects: { ...(a.archivedProjects as Snapshot['projects']), ...a.snapshot.projects } } : a.snapshot;
  const recap = annualWrapped(a.current, snapshot, a.year, a.personId, a.through ?? undefined, joined, quarter);
  /* Both years over the same dates: from 1 January, or from the day the
     account was created when that was during the year before, to the end of
     the year or today's date. Both drop the same kind of task (no known
     completer), so the two figures stay like for like. */
  const compareFrom = quarter === null ? comparisonStart(a.year, joined, a.through) : quarterComparisonStart({ year: a.year, quarter }, joined);
  const earlier = previousPeriod({ year: a.year, quarter });
  const before = a.previous && compareFrom
    ? annualWrapped(a.previous, a.snapshot, earlier.year, a.personId, a.through ? sameDateIn(a.year - 1, a.through) : undefined, null, earlier.quarter)
    : null;
  /* A quarter is compared whole with the one before; a year, over the same dates. */
  const nowFrom = compareFrom && quarter === null ? sameDateIn(a.year, compareFrom).getTime() : 0;
  const comparison = before && compareFrom ? {
    now: recap.completed.filter((task) => Date.parse(task.completed_at) >= nowFrom).length,
    before: before.completed.filter((task) => Date.parse(task.completed_at) >= compareFrom.getTime()).length,
    since: quarter !== null || (compareFrom.getMonth() === 0 && compareFrom.getDate() === 1) ? null : format(sameDateIn(a.year, compareFrom), 'yyyy-MM-dd'),
  } : null;
  /* Over the completions whose priority is known: a deleted task's is not, and counting it as P4 would make one up. */
  const priorities = mostlyKnown(recap.completed, (task) => task.priority !== undefined)
    ? recap.completed.reduce((counts, task) => {
      if (task.priority !== undefined) counts[toDisplayPriority(task.priority) - 1] += 1;
      return counts;
    }, [0, 0, 0, 0])
    : null;
  const labelled = mostlyKnown(recap.completed, (task) => Array.isArray(task.labels));
  const standing = karmaStanding(a.snapshot.user?.karma);
  const goalStreak = goalStreakOf(a.productivity?.goals, a.year, a.through, quarter === null ? undefined : periodBounds({ year: a.year, quarter }));
  const dailyGoal = a.productivity?.goals?.daily_goal;
  const weekdaySundayFirst = recap.weekdayAverages;
  const day = (iso: string) => format(new Date(iso), 'yyyy-MM-dd');
  const view: RecapView = {
    year: a.year,
    quarter,
    partial: !!a.through && a.through.getFullYear() === a.year,
    through: a.through,
    total: recap.summary.completedCount,
    comparison: comparison && comparison.before > 0 && comparison.now > 0 ? comparison : null,
    elapsedDays: recap.daysInYear,
    dayCounts: recap.dayCounts,
    bestDay: recap.bestDay,
    weekdayAverages: [...weekdaySundayFirst.slice(1), weekdaySundayFirst[0]],
    months: recap.months,
    byHour: recap.summary.byHour,
    projects: recap.summary.byProject.map((p) => ({ name: p.name, count: p.count, color: colorValue(snapshot.projects[p.projectId]?.color) })),
    priorities,
    /* The same rounding as the P1 to P4 shares drawn with it, so the headline
       is always the sum of the first two (33 % above "P2 · 34 %" otherwise). */
    focus: priorities ? (([p1, p2]) => p1 + p2)(shares(priorities)) : null,
    labels: labelled ? recap.summary.byLabel.filter((l) => !l.untagged).map((l) => ({ label: l.label, count: l.count, color: colorValue(Object.values(a.snapshot.labels).find((x) => x.name === l.label)?.color) })) : [],
    karma: standing && quarter === null ? {
      name: a.rankName(standing.rank.key), points: standing.karma, progress: standing.progress,
      from: standing.rank.from, to: standing.rank.to,
      nextName: standing.next ? a.rankName(standing.next.key) : null, remaining: standing.remaining,
    } : null,
    streak: goalStreak
      ? { ...goalStreak, kind: 'goal' }
      : recap.activeRun && recap.activeRun.count > 1 ? { ...recap.activeRun, kind: 'active' } : null,
    goal: typeof dailyGoal === 'number' && dailyGoal > 0
      ? { perDay: dailyGoal, ...goalDays(recap.dayCounts, dailyGoal, new Date(`${recap.firstDay}T12:00:00`), recap.daysInYear, a.productivity?.goals?.ignore_days ?? []) }
      : null,
    oldest: recap.hasCompleteCreationDates
      ? recap.oldestThree.map(({ task, days }) => ({ title: plainTitle(task.content), days, added: day(task.added_at!), done: day(task.completed_at) }))
      : [],
    scene: scenery(recap.completed),
    user: a.user,
    site: a.site,
    activeDays: recap.summary.activeDays,
    excluded: recap.unknownCompleter,
  };
  return { view, excluded: recap.unknownCompleter };
}
