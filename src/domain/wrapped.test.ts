import { describe, expect, it } from 'vitest';
import { annualWrapped, goalDays, longestActiveRun, recapAnnouncementYear, sameDateIn, shouldAnnounceAnnualRecap } from './wrapped';
import type { CompletedItem, Snapshot } from './types';

const snapshot = { items: {}, projects: {} } as unknown as Snapshot;
const item = (id: string, completed_at: string, added_at?: string): CompletedItem => ({
  id, user_id: 'u', project_id: 'p', section_id: null, content: id, completed_at, added_at,
});

describe('annual recap', () => {
  it('announces from 7 December to 7 January, once a year, on a clear launch', () => {
    const january = new Date(2027, 0, 7);
    expect(shouldAnnounceAnnualRecap(january, true, null, true)).toBe(true);
    expect(shouldAnnounceAnnualRecap(january, true, 2025, true)).toBe(true);
    expect(shouldAnnounceAnnualRecap(january, true, 2026, true)).toBe(false);
    expect(shouldAnnounceAnnualRecap(january, true, null, false)).toBe(false);
    expect(shouldAnnounceAnnualRecap(january, false, null, true)).toBe(false);
    expect(shouldAnnounceAnnualRecap(new Date(2027, 1, 1), true, null, true)).toBe(false);
    const december = new Date(2026, 11, 8);
    expect(recapAnnouncementYear(new Date(2026, 11, 6))).toBeNull();
    expect(recapAnnouncementYear(new Date(2026, 11, 7))).toBe(2026);
    expect(recapAnnouncementYear(new Date(2027, 0, 7))).toBe(2026);
    expect(recapAnnouncementYear(new Date(2027, 0, 8))).toBeNull();
    expect(shouldAnnounceAnnualRecap(december, true, null, true)).toBe(true);
    expect(shouldAnnounceAnnualRecap(december, true, 2025, true)).toBe(true);
    expect(shouldAnnounceAnnualRecap(december, true, 2026, true)).toBe(false);
  });
  it('uses the local calendar year, includes recurring occurrences and handles leap years', () => {
    const result = annualWrapped([
      item('repeat', '2024-02-29T12:00:00Z', '2024-01-01T12:00:00Z'),
      item('repeat', '2024-03-01T12:00:00Z', '2024-01-01T12:00:00Z'),
      item('outside', '2025-02-01T12:00:00Z'),
    ], snapshot, 2024);
    expect(result.summary.completedCount).toBe(2);
    expect(result.daysInYear).toBe(366);
    expect(result.months.slice(1, 3)).toEqual([1, 1]);
    expect(result.oldest?.days).toBe(60);
  });

  it('does not invent a creation date or use a date after completion', () => {
    const result = annualWrapped([
      item('missing', '2025-04-01T12:00:00Z'),
      item('invalid', '2025-04-01T12:00:00Z', '2026-01-01T12:00:00Z'),
    ], snapshot, 2025);
    expect(result.oldest).toBeNull();
    expect(result.summary.completedCount).toBe(2);
  });

  it('excludes collaborators and reports completions whose author is unknown', () => {
    const result = annualWrapped([
      { ...item('mine', '2025-04-01T12:00:00Z'), completed_by_uid: 'me' },
      { ...item('theirs', '2025-04-01T12:00:00Z'), completed_by_uid: 'other' },
      item('unknown', '2025-04-01T12:00:00Z'),
    ], snapshot, 2025, 'me');
    expect(result.summary.completedCount).toBe(1);
    expect(result.unknownCompleter).toBe(1);
  });

  it('uses only elapsed days and completions in an in-progress year', () => {
    const result = annualWrapped([
      item('before', '2026-01-02T12:00:00Z'),
      item('after', '2026-12-01T12:00:00Z'),
    ], snapshot, 2026, undefined, new Date(2026, 0, 10, 23, 59));
    expect(result.summary.completedCount).toBe(1);
    expect(result.daysInYear).toBe(10);
    expect(result.weekdayAverages.every(Number.isFinite)).toBe(true);
  });

  it('does not treat the creation of a recurring series as an occurrence waiting to be done', () => {
    const result = annualWrapped([
      { ...item('habit', '2025-04-01T12:00:00Z', '2020-01-01T12:00:00Z'), is_recurring: true },
      item('one-off', '2025-04-01T12:00:00Z', '2025-03-01T12:00:00Z'),
    ], snapshot, 2025);
    expect(result.oldest?.task.id).toBe('one-off');
  });
});

describe('what the recap states without inventing history (#444)', () => {
  it('finds the longest run of consecutive active days, and only those', () => {
    expect(longestActiveRun([])).toBeNull();
    expect(longestActiveRun(['2026-03-01', '2026-03-02', '2026-03-02', '2026-03-03', '2026-03-10', '2026-03-11']))
      .toEqual({ count: 3, start: '2026-03-01', end: '2026-03-03' });
    expect(longestActiveRun(['2026-03-31', '2026-04-01'])).toEqual({ count: 2, start: '2026-03-31', end: '2026-04-01' });
  });

  it('counts goal days from the current goal over the days that have passed, not 365', () => {
    const counts = new Map([['2026-01-01', 5], ['2026-01-02', 2], ['2026-01-03', 7]]);
    const { reached, days } = goalDays(counts, 5, 2026, 4);
    expect(days).toEqual([true, false, true, false]);
    expect(reached).toBe(2);
  });

  it('takes the same date in the year before, even for 29 February', () => {
    const date = sameDateIn(2025, new Date(2028, 1, 29));
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2025, 1, 28]);
    const day = sameDateIn(2025, new Date(2026, 11, 7));
    expect([day.getMonth(), day.getDate()]).toEqual([11, 7]);
  });

  it('stops the year before at the same hour, not at midnight, so both periods are the same length', () => {
    const at = new Date(2026, 11, 7, 18, 4, 36);
    const before = sameDateIn(2025, at);
    expect([before.getHours(), before.getMinutes(), before.getSeconds()]).toEqual([18, 4, 36]);
  });
});
