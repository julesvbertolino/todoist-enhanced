import { differenceInCalendarDays, format, startOfDay } from 'date-fns';
import { isCountableCompletion, summariseInsights } from './insights';
import type { CompletedItem, Snapshot } from './types';

/**
 * The year to announce, from 7 December to 7 January: the year that is ending
 * in December (told "so far"), the one that just ended in the first week of
 * January. Outside that window there is nothing to announce.
 */
export function recapAnnouncementYear(now: Date): number | null {
  if (now.getMonth() === 11 && now.getDate() >= 7) return now.getFullYear();
  if (now.getMonth() === 0 && now.getDate() <= 7) return now.getFullYear() - 1;
  return null;
}

/** What a recap is about: a whole year, or one of its quarters (#638). */
export interface RecapPeriod { year: number; quarter: number | null }

export const periodKey = (p: RecapPeriod): string => p.quarter === null ? `${p.year}` : `${p.year}-Q${p.quarter}`;
/** First instant of the period, and first instant after it. */
export const periodBounds = ({ year, quarter }: RecapPeriod): [Date, Date] => quarter === null
  ? [new Date(year, 0, 1), new Date(year + 1, 0, 1)]
  : [new Date(year, (quarter - 1) * 3, 1), new Date(year, quarter * 3, 1)];
export const previousPeriod = ({ year, quarter }: RecapPeriod): RecapPeriod => quarter === null
  ? { year: year - 1, quarter: null }
  : quarter === 1 ? { year: year - 1, quarter: 4 } : { year, quarter: quarter - 1 };
/** The last quarter that is over. */
export const lastQuarter = (now: Date): RecapPeriod =>
  previousPeriod({ year: now.getFullYear(), quarter: Math.floor(now.getMonth() / 3) + 1 });

/** A quarter is announced during the first week of the one that follows. */
export function quarterToAnnounce(now: Date): RecapPeriod | null {
  return now.getMonth() % 3 === 0 && now.getDate() <= 7 ? lastQuarter(now) : null;
}

/**
 * The one recap to announce on this launch, if any. A year not seen yet wins
 * over the quarter that ends with it, so there are never two at once; seen (in
 * December, say), it leaves the first week of January to the last quarter.
 */
export function recapToAnnounce(now: Date, prefs: { yearlyRecap: boolean; seenYearlyRecap: number | null; quarterlyRecap: boolean; seenQuarterlyRecap: string | null }): RecapPeriod | null {
  const year = recapAnnouncementYear(now);
  if (prefs.yearlyRecap && year !== null && (prefs.seenYearlyRecap === null || prefs.seenYearlyRecap < year)) return { year, quarter: null };
  const quarter = quarterToAnnounce(now);
  if (!prefs.quarterlyRecap || !quarter) return null;
  return prefs.seenQuarterlyRecap === null || prefs.seenQuarterlyRecap < periodKey(quarter) ? quarter : null;
}

/**
 * Where the comparison with the quarter before starts: its first day, or the
 * day the account was created when that was during it. Null under four weeks.
 */
export function quarterComparisonStart(period: RecapPeriod, joined: Date | null): Date | null {
  const [from, to] = periodBounds(previousPeriod(period));
  const start = joined && joined > from ? startOfDay(joined) : from;
  return differenceInCalendarDays(to, start) >= MIN_COMPARISON_DAYS ? start : null;
}

/** The recap is announced once per year, on a clear launch, inside the window. */
export function shouldAnnounceAnnualRecap(now: Date, enabled: boolean, lastSeen: number | null, clearLaunch: boolean): boolean {
  const year = recapAnnouncementYear(now);
  return clearLaunch && enabled && year !== null && (lastSeen === null || lastSeen < year);
}

/**
 * The local day the account was created, from Todoist's `joined_at`, or null
 * when Todoist does not say. Read with at most milliseconds, as every engine
 * parses that, whatever precision the API sends.
 */
export function accountStart(user: { joined_at?: string | null } | null | undefined): Date | null {
  const raw = user?.joined_at;
  if (!raw) return null;
  const at = new Date(raw.replace(/(\.\d{3})\d+/, '$1'));
  return Number.isFinite(at.getTime()) ? startOfDay(at) : null;
}

/** Whether the account already existed on the first day of `year`, so the whole year is history it can have. */
export function coversYear(joined: Date | null, year: number): boolean {
  return !joined || joined <= new Date(year, 0, 1);
}

/** The first day the recap of `year` can hold anything: 1 January, or the day the account was created. */
export function firstDayOf(year: number, joined: Date | null): Date {
  return joined && joined.getFullYear() === year ? joined : new Date(year, 0, 1);
}

/**
 * A recap describes completion events, including each recurring occurrence.
 *
 * The days it averages over start on 1 January, or on the day the account was
 * created when that is later: a year in which the account existed for three
 * months is not averaged over twelve.
 */
export function annualWrapped(items: CompletedItem[], snapshot: Snapshot, year: number, personId?: string, through?: Date, joined: Date | null = null, quarter: number | null = null) {
  const partial = !!through && through.getFullYear() === year;
  const [start, next] = periodBounds({ year, quarter });
  const end = partial ? through! : next;
  const first = joined && joined > start && joined < next ? joined : start;
  const inPeriod = items.filter((item) => {
    const date = new Date(item.completed_at);
    return Number.isFinite(date.getTime()) && date >= start && date < next && date <= end && isCountableCompletion(item, snapshot);
  });
  const unknownCompleter = personId ? inPeriod.filter((item) => !item.completed_by_uid).length : 0;
  const completed = personId ? inPeriod.filter((item) => item.completed_by_uid === personId) : inPeriod;
  const summary = summariseInsights(completed, [], snapshot, new Date(year, 11, 31));
  const months = Array<number>(12).fill(0);
  const weekdays = Array<number>(7).fill(0);
  const weekdayDays = Array<number>(7).fill(0);
  for (let d = new Date(first.getFullYear(), first.getMonth(), first.getDate(), 12); d < next && (partial ? d <= new Date(end.getFullYear(), end.getMonth(), end.getDate(), 12) : true); d.setDate(d.getDate() + 1)) weekdayDays[d.getDay()] += 1;
  let oldest: { task: CompletedItem; days: number } | null = null;
  const waits: Array<{ task: CompletedItem; days: number }> = [];
  for (const task of completed) {
    const at = new Date(task.completed_at);
    months[at.getMonth()] += 1;
    weekdays[at.getDay()] += 1;
    if (task.is_recurring || task.history_only || !task.added_at) continue;
    const created = new Date(task.added_at);
    if (!Number.isFinite(created.getTime()) || created > at) continue;
    const days = differenceInCalendarDays(at, created);
    waits.push({ task, days });
    if (!oldest || days > oldest.days) oldest = { task, days };
  }
  const bestDay = summary.byDay.reduce<(typeof summary.byDay)[number] | null>(
    (best, day) => !best || day.count > best.count ? day : best, null,
  );
  const dayCounts = new Map(summary.byDay.map((entry) => [entry.date, entry.count] as const));
  return { year, completed, unknownCompleter, summary, dayCounts, activeRun: longestActiveRun(summary.byDay.map((entry) => entry.date)), months, weekdays, weekdayAverages: weekdays.map((count, i) => weekdayDays[i] ? count / weekdayDays[i] : 0), bestDay, oldest, oldestThree: waits.sort((a, b) => b.days - a.days).slice(0, 3),
    hasCompleteCreationDates: completed.filter((task) => !task.is_recurring && !task.history_only).every((task) => {
      if (!task.added_at) return false;
      const created = Date.parse(task.added_at);
      return Number.isFinite(created) && created <= Date.parse(task.completed_at);
    }),
    daysInYear: Math.max(1, partial ? differenceInCalendarDays(end, first) + 1 : differenceInCalendarDays(next, first)),
    firstDay: format(first, 'yyyy-MM-dd') };
}

/** The longest run of consecutive days that each hold at least one completion. */
export function longestActiveRun(dates: string[]): { count: number; start: string; end: string } | null {
  const sorted = [...new Set(dates)].sort();
  let best: { count: number; start: string; end: string } | null = null;
  let start = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    const last = i === sorted.length - 1;
    if (!last && differenceInCalendarDays(new Date(`${sorted[i + 1]}T12:00:00`), new Date(`${sorted[i]}T12:00:00`)) === 1) continue;
    const count = i - start + 1;
    if (!best || count > best.count) best = { count, start: sorted[start], end: sorted[i] };
    start = i + 1;
  }
  return best;
}

/**
 * Days of the year on which the completions reached `goal`, with one entry
 * per elapsed day from `first` (1 January when a year is given, or the day the
 * account was created), the weekdays the goal ignores left out as Todoist
 * leaves them out of its streaks. Todoist's documentation numbers them 0
 * (Sunday) to 6; Sunday written 7 is read as Sunday too. It applies today's
 * goal to every day: Todoist does not keep how the goal changed through the
 * year.
 */
export function goalDays(dayCounts: Map<string, number>, goal: number, first: number | Date, elapsed: number, ignoreDays: readonly number[] = []): { reached: number; days: boolean[] } {
  const start = typeof first === 'number' ? new Date(first, 0, 1) : first;
  const ignored = new Set(ignoreDays.filter((d) => Number.isInteger(d)).map((d) => d % 7));
  const days: boolean[] = [];
  for (let i = 0; i < elapsed; i += 1) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    if (ignored.size < 7 && ignored.has(day.getDay())) continue;
    days.push((dayCounts.get(format(day, 'yyyy-MM-dd')) ?? 0) >= goal);
  }
  return { reached: days.filter(Boolean).length, days };
}

/** The shortest stretch of two years worth comparing: under four weeks, a week of holiday would decide it. */
export const MIN_COMPARISON_DAYS = 28;

/**
 * Where the comparison of `year` with the year before starts, in the year
 * before: 1 January, or the day the account was created when that was during
 * the year before. Both years are then compared over the same dates, from that
 * day to the end of the year (or to today's date in a year in progress), so
 * "twice as many" never only says when the history began. Null when there is
 * nothing fair to compare: the account was created this year, or too late in
 * the year before to leave four weeks.
 */
export function comparisonStart(year: number, joined: Date | null, through: Date | null): Date | null {
  const first = new Date(year - 1, 0, 1);
  if (joined && joined.getFullYear() >= year) return null;
  const start = joined && joined > first ? startOfDay(joined) : first;
  const end = through && through.getFullYear() === year ? sameDateIn(year - 1, through) : new Date(year, 0, 1);
  return differenceInCalendarDays(end, start) >= MIN_COMPARISON_DAYS ? start : null;
}

/** The same calendar date in another year, so a year in progress is compared with what the last one had at this point. */
export function sameDateIn(year: number, date: Date): Date {
  const last = new Date(year, date.getMonth() + 1, 0).getDate();
  /* The same moment of the day too: a year in progress stops at this hour, so the year before must not run to midnight. */
  return new Date(year, date.getMonth(), Math.min(date.getDate(), last), date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds());
}
