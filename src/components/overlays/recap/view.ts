import { differenceInCalendarDays, format } from 'date-fns';
import { accountStart, annualWrapped, coversYear, goalDays, sameDateIn } from '@/domain/wrapped';
import { shares } from './markup';
import { karmaStanding } from '@/domain/karma';
import { plainTitle } from '@/domain/markdown';
import { colorValue } from '@/domain/colors';
import type { CompletedItem, Snapshot } from '@/domain/types';
import type { RecapView } from './story';

export interface Productivity {
  goals?: { daily_goal?: number; max_daily_streak?: { count?: number; start?: string; end?: string } };
}

export interface ViewArgs {
  current: CompletedItem[];
  previous: CompletedItem[] | null;
  snapshot: Snapshot;
  /** Only this person's completions count; undefined in the demo. */
  personId?: string;
  year: number;
  /** Today, when the year is not over. */
  through: Date | null;
  productivity: Productivity | null;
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
 * Todoist's longest goal streak is the longest of the account's whole life.
 * The recap tells its part inside the year (and before today, in a year in
 * progress), so a run that began in December of the year before is not
 * counted as this year's.
 */
function streakWithin(streak: { count: number; start: string; end: string }, year: number, through: Date | null) {
  const first = `${year}-01-01`;
  const last = through && through.getFullYear() === year ? format(through, 'yyyy-MM-dd') : `${year}-12-31`;
  if (streak.start >= first && streak.end <= last) return streak;
  const start = streak.start < first ? first : streak.start;
  const end = streak.end > last ? last : streak.end;
  const count = differenceInCalendarDays(new Date(`${end}T12:00:00`), new Date(`${start}T12:00:00`)) + 1;
  return { count: Math.min(count, streak.count), start, end };
}

/**
 * Everything the slides say, from what was read.
 *
 * A year in progress is compared with the same dates of the year before, so
 * that "more than last year" is never a part of a year against a whole one.
 */
export function buildRecapView(a: ViewArgs): { view: RecapView; excluded: number } {
  const joined = accountStart(a.snapshot.user);
  const recap = annualWrapped(a.current, a.snapshot, a.year, a.personId, a.through ?? undefined, joined);
  /* A year the account only partly covered is not compared with: "three times
     as many as last year" would only say when the account was created. */
  const before = a.previous && coversYear(joined, a.year - 1)
    ? annualWrapped(a.previous, a.snapshot, a.year - 1, a.personId, a.through ? sameDateIn(a.year - 1, a.through) : undefined)
    : null;
  // Both years drop the same kind of task (no known completer), so the two figures stay like for like.
  const comparable = before && before.summary.completedCount > 0;
  const priorities = recap.completed.every((task) => task.priority !== undefined)
    ? [recap.summary.priorities.p1, recap.summary.priorities.p2, recap.summary.priorities.p3, recap.summary.priorities.p4]
    : null;
  const labelled = recap.completed.every((task) => Array.isArray(task.labels));
  const standing = karmaStanding(a.snapshot.user?.karma);
  const rawStreak = a.productivity?.goals?.max_daily_streak;
  /* Only the date matters; a timestamp from the API must not break the slides. */
  const rawGoalStreak = rawStreak ? { ...rawStreak, start: rawStreak.start?.slice(0, 10), end: rawStreak.end?.slice(0, 10) } : undefined;
  const overlaps = !!rawGoalStreak && typeof rawGoalStreak.count === 'number' && rawGoalStreak.count > 1 && !!rawGoalStreak.start && !!rawGoalStreak.end
    && rawGoalStreak.end >= `${a.year}-01-01` && rawGoalStreak.start <= `${a.year}-12-31`;
  const goalStreak = overlaps ? streakWithin(rawGoalStreak as { count: number; start: string; end: string }, a.year, a.through) : undefined;
  const reachesYear = !!goalStreak && goalStreak.count > 1;
  const dailyGoal = a.productivity?.goals?.daily_goal;
  const weekdaySundayFirst = recap.weekdayAverages;
  const day = (iso: string) => format(new Date(iso), 'yyyy-MM-dd');
  const view: RecapView = {
    year: a.year,
    partial: !!a.through && a.through.getFullYear() === a.year,
    through: a.through,
    total: recap.summary.completedCount,
    previous: comparable ? before.summary.completedCount : null,
    elapsedDays: recap.daysInYear,
    dayCounts: recap.dayCounts,
    bestDay: recap.bestDay,
    weekdayAverages: [...weekdaySundayFirst.slice(1), weekdaySundayFirst[0]],
    months: recap.months,
    byHour: recap.summary.byHour,
    projects: recap.summary.byProject.map((p) => ({ name: p.name, count: p.count, color: colorValue(a.snapshot.projects[p.projectId]?.color) })),
    priorities,
    /* The same rounding as the P1 to P4 shares drawn with it, so the headline
       is always the sum of the first two (33 % above "P2 · 34 %" otherwise). */
    focus: priorities ? (([p1, p2]) => p1 + p2)(shares(priorities)) : null,
    labels: labelled ? recap.summary.byLabel.filter((l) => !l.untagged).map((l) => ({ label: l.label, count: l.count, color: colorValue(Object.values(a.snapshot.labels).find((x) => x.name === l.label)?.color) })) : [],
    karma: standing ? {
      name: a.rankName(standing.rank.key), points: standing.karma, progress: standing.progress,
      from: standing.rank.from, to: standing.rank.to,
      nextName: standing.next ? a.rankName(standing.next.key) : null, remaining: standing.remaining,
    } : null,
    streak: reachesYear && goalStreak
      ? { count: goalStreak.count!, start: goalStreak.start!, end: goalStreak.end!, kind: 'goal' }
      : recap.activeRun && recap.activeRun.count > 1 ? { ...recap.activeRun, kind: 'active' } : null,
    goal: typeof dailyGoal === 'number' && dailyGoal > 0
      ? { perDay: dailyGoal, ...goalDays(recap.dayCounts, dailyGoal, new Date(`${recap.firstDay}T12:00:00`), recap.daysInYear) }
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
