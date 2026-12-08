import { format } from 'date-fns';
import { annualWrapped, goalDays, sameDateIn } from '@/domain/wrapped';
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
 * Everything the slides say, from what was read.
 *
 * A year in progress is compared with the same dates of the year before, so
 * that "more than last year" is never a part of a year against a whole one.
 */
export function buildRecapView(a: ViewArgs): { view: RecapView; excluded: number } {
  const recap = annualWrapped(a.current, a.snapshot, a.year, a.personId, a.through ?? undefined);
  const before = a.previous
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
  const goalStreak = rawStreak ? { ...rawStreak, start: rawStreak.start?.slice(0, 10), end: rawStreak.end?.slice(0, 10) } : undefined;
  const reachesYear = !!goalStreak && typeof goalStreak.count === 'number' && goalStreak.count > 1 && !!goalStreak.start && !!goalStreak.end
    && goalStreak.end >= `${a.year}-01-01` && goalStreak.start <= `${a.year}-12-31`;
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
    focus: priorities ? recap.summary.focusScore : null,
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
      ? { perDay: dailyGoal, ...goalDays(recap.dayCounts, dailyGoal, a.year, recap.daysInYear) }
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
