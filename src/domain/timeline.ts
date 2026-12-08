import { addDays, differenceInCalendarDays, startOfDay } from 'date-fns';
import { deadlineDate, dueDate, hasTime, toApiDate } from './dates';
import { calendarDue, minuteOfDay } from './calendar';
import type { Item, TodoistDeadline } from './types';

/** How much time one screen of the Timeline holds. */
export type TimelineScale = 'weeks' | 'month' | 'quarter';
export const TIMELINE_SCALES: TimelineScale[] = ['weeks', 'month', 'quarter'];
/** The width of one day, in pixels, at each scale. */
export const TIMELINE_DAY_WIDTH: Record<TimelineScale, number> = { weeks: 56, month: 26, quarter: 10 };
/** A phone has a narrow names column and narrower days, so about a week shows beside it. */
export const TIMELINE_DAY_WIDTH_SMALL: Record<TimelineScale, number> = { weeks: 30, month: 16, quarter: 6 };

export function timelineScale(value: unknown): TimelineScale {
  return TIMELINE_SCALES.includes(value as TimelineScale) ? value as TimelineScale : 'weeks';
}

/**
 * Where a task sits on the Timeline. A task has no end date in Todoist, so a
 * bar runs from its date to its deadline: a window, not a length of work.
 * - `range`: a date and a later (or same-day) deadline.
 * - `day`: a date only, or a deadline that comes before the date. One day.
 * - `deadline`: a deadline only, drawn as a marker.
 * Null for a task with neither: it belongs to the No date panel.
 */
export interface TimelineSpan {
  kind: 'range' | 'day' | 'deadline';
  start: Date;
  end: Date;
}

export function timelineSpan(item: Item): TimelineSpan | null {
  const due = dueDate(item);
  const deadline = deadlineDate(item);
  if (due && deadline && differenceInCalendarDays(deadline, due) >= 0) {
    return { kind: 'range', start: startOfDay(due), end: deadline };
  }
  if (due) return { kind: 'day', start: startOfDay(due), end: startOfDay(due) };
  if (deadline) return { kind: 'deadline', start: deadline, end: deadline };
  return null;
}

/** Days late: a deadline that has passed on a task still open. 0 otherwise. */
export function timelineLateDays(item: Item, today: Date): number {
  const deadline = deadlineDate(item);
  if (item.checked || !deadline) return 0;
  return Math.max(0, differenceInCalendarDays(startOfDay(today), deadline));
}

const deadlineOn = (item: Item, day: Date): TodoistDeadline => ({ ...(item.deadline ?? { lang: 'en' }), date: toApiDate(day) });

/**
 * What moving a bar by `days` writes: the date moves (keeping its time and
 * its repeat), and the deadline moves with it so the window keeps its length.
 * A marker moves its deadline only.
 */
export function timelineMovePatch(item: Item, days: number): { due?: Item['due']; deadline?: TodoistDeadline } | null {
  if (days === 0) return null;
  const due = dueDate(item);
  const deadline = deadlineDate(item);
  const patch: { due?: Item['due']; deadline?: TodoistDeadline } = {};
  if (due) patch.due = calendarDue(item, addDays(startOfDay(due), days), hasTime(item.due) ? minuteOfDay(due) : null);
  if (deadline) patch.deadline = deadlineOn(item, addDays(deadline, days));
  return patch.due || patch.deadline ? patch : null;
}

/**
 * What stretching the end of a bar by `days` writes: a new deadline, never
 * before the task's date. Null when nothing would change.
 */
export function timelineStretchPatch(item: Item, days: number): { deadline: TodoistDeadline } | null {
  const span = timelineSpan(item);
  if (!span || span.kind === 'deadline' || days === 0) return null;
  const end = addDays(span.end, days);
  const clamped = differenceInCalendarDays(end, span.start) < 0 ? span.start : end;
  if (differenceInCalendarDays(clamped, span.end) === 0 && item.deadline) return null;
  return { deadline: deadlineOn(item, clamped) };
}

/** The first day drawn: the Monday of the week before today's. */
export function timelineStart(today: Date): Date {
  const day = startOfDay(today);
  return addDays(day, -((day.getDay() + 6) % 7) - 7);
}

/** How many days are drawn at each scale: room to scroll on both sides of today. */
export const TIMELINE_LENGTH: Record<TimelineScale, number> = { weeks: 63, month: 98, quarter: 182 };

/** How far back the Timeline reaches for an open task that started long ago. */
const MAX_PAST_DAYS = 126;
/** The most days the Timeline ever draws, whatever the dates it holds. */
export const TIMELINE_MAX_DAYS = 400;

const mondayOf = (day: Date) => addDays(startOfDay(day), -((day.getDay() + 6) % 7));

/**
 * The days the Timeline draws: from the week before today (earlier when an
 * open task started before, up to 18 weeks back) to a scale's worth of days,
 * or two weeks past the last bar. Always whole weeks from a Monday.
 */
export function timelineRange(today: Date, scale: TimelineScale, spans: TimelineSpan[]): { start: Date; days: number } {
  const base = timelineStart(today);
  const floor = mondayOf(addDays(startOfDay(today), -MAX_PAST_DAYS));
  let start = base;
  let end = addDays(base, TIMELINE_LENGTH[scale]);
  for (const span of spans) {
    if (span.start < start) start = span.start < floor ? floor : mondayOf(span.start);
    const after = addDays(startOfDay(span.end), 14);
    if (after > end) end = after;
  }
  const days = Math.min(TIMELINE_MAX_DAYS, Math.ceil((differenceInCalendarDays(end, start) + 1) / 7) * 7);
  return { start, days };
}
