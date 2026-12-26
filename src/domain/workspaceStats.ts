import { isUncompletable, type Snapshot } from './types';
import { differenceInCalendarDays, differenceInDays, differenceInMonths, addMonths, startOfDay, subDays } from 'date-fns';
import { intlNumber } from '@/lib/intl';

const unit = (locale: string, unit: 'year' | 'month' | 'day', value: number) =>
  intlNumber(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(value);

/**
 * How long ago something started, in the two largest units that apply:
 * "2 years, 6 months", "3 months, 12 days", "5 days". Under a day it is "today".
 */
export function elapsed(from: Date, now: Date, locale: string, today: string): string {
  if (!Number.isFinite(from.getTime()) || from > now) return today;
  const months = differenceInMonths(now, from);
  const years = Math.floor(months / 12);
  const restMonths = months % 12;
  const days = differenceInDays(now, addMonths(from, months));
  const parts: string[] = [];
  if (years > 0) parts.push(unit(locale, 'year', years));
  if (restMonths > 0) parts.push(unit(locale, 'month', restMonths));
  if (years === 0 && days > 0) parts.push(unit(locale, 'day', days));
  if (parts.length === 0) return today;
  return parts.slice(0, 2).join(', ');
}

/** Completed tasks per project in each of the last `weeks` seven-day spans, oldest first. */
export function weeklyCompletions(
  items: Array<{ project_id: string; completed_at: string }>,
  now: Date,
  weeks = 8,
): Record<string, number[]> {
  const today = startOfDay(now);
  const out: Record<string, number[]> = {};
  for (const item of items) {
    const at = new Date(item.completed_at);
    if (!Number.isFinite(at.getTime())) continue;
    const ago = differenceInCalendarDays(today, startOfDay(at));
    if (ago < 0 || ago >= weeks * 7) continue;
    const bucket = weeks - 1 - Math.floor(ago / 7);
    (out[item.project_id] ??= Array.from({ length: weeks }, () => 0))[bucket] += 1;
  }
  return out;
}

export const weeksStart = (now: Date, weeks = 8): Date => subDays(startOfDay(now), weeks * 7 - 1);

/**
 * How long My projects keeps what it read when nothing it shows has changed
 * (#527). It used to read everything again, eight weeks of history included,
 * on every sync, so every 45 seconds while it stayed open.
 */
export const WORKSPACE_FRESH_MS = 10 * 60_000;
/** A change refreshes it, but never sooner than this after the last read. */
export const WORKSPACE_GAP_MS = 60_000;

/**
 * What the page's figures depend on, in a few bytes: a task completed,
 * reopened, added, deleted or moved to its next date, a project archived or
 * moved. Edits to anything else leave it as it was. Order-independent, so the
 * order keys come back in does not count as a change.
 */
export function workspaceSignature(
  items: Record<string, { checked?: boolean; project_id?: string; due?: { date?: string } | null }>,
  projects: Record<string, { is_archived?: boolean; workspace_id?: string | null }>,
): string {
  let sum = 0;
  const add = (text: string) => {
    let hash = 0;
    for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
    sum = (sum + hash) | 0;
  };
  for (const id in items) add(`${id}|${items[id].checked ? 1 : 0}|${items[id].project_id}|${items[id].due?.date ?? ''}`);
  for (const id in projects) add(`p${id}|${projects[id].is_archived ? 1 : 0}|${projects[id].workspace_id ?? ''}`);
  return `${Object.keys(items).length}.${Object.keys(projects).length}.${sum}`;
}

/** When to read My projects again: 0 now, a delay in ms, or null to keep what is saved. */
export function workspaceRefreshDelay(fetchedAt: number | undefined, now: number, changed: boolean): number | null {
  const age = fetchedAt === undefined ? Infinity : now - fetchedAt;
  if (age < 0 || age >= WORKSPACE_FRESH_MS) return 0;
  return changed ? Math.max(0, WORKSPACE_GAP_MS - age) : null;
}

/** Include archived projects too. Their progress uses the same local tasks. */
export function workspaceTaskCounts(items: Snapshot['items']) {
  const counts = new Map<string, { open: number; done: number }>();
  for (const item of Object.values(items)) {
    if (item.is_deleted) continue;
    let count = counts.get(item.project_id);
    if (!count) {
      count = { open: 0, done: 0 };
      counts.set(item.project_id, count);
    }
    if (item.checked) count.done++;
    else if (!isUncompletable(item)) count.open++;
  }
  return counts;
}
