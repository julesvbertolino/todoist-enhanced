import { describe, expect, it } from 'vitest';
import { item, due } from '@/test/items';
import { toApiDate } from './dates';
import { calendarPrefs } from './calendar';
import { defaultViewPrefs } from './types';
import { timelineLateDays, timelineMovePatch, timelineRange, timelineScale, timelineSpan, timelineStretchPatch } from './timeline';

const deadline = (date: string) => ({ date, lang: 'en' });
const day = (date: Date) => toApiDate(date);

describe('where a task sits on the Timeline', () => {
  it('runs from the date to the deadline', () => {
    const span = timelineSpan(item({ due: due('2026-12-08'), deadline: deadline('2026-12-12') }))!;
    expect([span.kind, day(span.start), day(span.end)]).toEqual(['range', '2026-12-08', '2026-12-12']);
  });
  it('takes one day for a date alone, also at a time of day', () => {
    const span = timelineSpan(item({ due: due('2026-12-08T09:30:00') }))!;
    expect([span.kind, day(span.start), day(span.end)]).toEqual(['day', '2026-12-08', '2026-12-08']);
  });
  it('takes one day when the deadline comes before the date', () => {
    expect(timelineSpan(item({ due: due('2026-12-08'), deadline: deadline('2026-12-01') }))!.kind).toBe('day');
  });
  it('marks a deadline alone, and leaves an undated task out', () => {
    expect(timelineSpan(item({ due: null, deadline: deadline('2026-12-20') }))!.kind).toBe('deadline');
    expect(timelineSpan(item({ due: null }))).toBeNull();
  });
  it('counts late days on open tasks only', () => {
    const today = new Date(2026, 11, 8);
    expect(timelineLateDays(item({ deadline: deadline('2026-12-05') }), today)).toBe(3);
    expect(timelineLateDays(item({ deadline: deadline('2026-12-05'), checked: true }), today)).toBe(0);
    expect(timelineLateDays(item({ deadline: deadline('2026-12-10') }), today)).toBe(0);
  });
});

describe('what dragging writes', () => {
  it('moves the date and the deadline together, keeping the time and the repeat', () => {
    const task = item({ due: due('2026-12-08T09:30:00', { is_recurring: true, string: 'every week' }), deadline: deadline('2026-12-12') });
    const patch = timelineMovePatch(task, 3)!;
    expect(patch.due).toMatchObject({ date: '2026-12-11T09:30:00', is_recurring: true, string: 'every week' });
    expect(patch.deadline).toEqual({ date: '2026-12-15', lang: 'en' });
  });
  it('moves a marker by its deadline and writes nothing for no move', () => {
    expect(timelineMovePatch(item({ due: null, deadline: deadline('2026-12-12') }), -2)).toEqual({ deadline: { date: '2026-12-10', lang: 'en' } });
    expect(timelineMovePatch(item({ due: due('2026-12-08') }), 0)).toBeNull();
  });
  it('stretches into a new deadline, never before the date', () => {
    const task = item({ due: due('2026-12-08'), deadline: deadline('2026-12-10') });
    expect(timelineStretchPatch(task, 2)).toEqual({ deadline: { date: '2026-12-12', lang: 'en' } });
    expect(timelineStretchPatch(task, -9)).toEqual({ deadline: { date: '2026-12-08', lang: 'en' } });
  });
  it('gives a one-day task its first deadline when stretched', () => {
    expect(timelineStretchPatch(item({ due: due('2026-12-08') }), 4)).toEqual({ deadline: { date: '2026-12-12', lang: 'en' } });
    expect(timelineStretchPatch(item({ due: null, deadline: deadline('2026-12-12') }), 4)).toBeNull();
  });
});

describe('the days drawn', () => {
  const today = new Date(2026, 11, 9); // a Wednesday
  it('starts on the Monday of the week before and holds whole weeks', () => {
    const range = timelineRange(today, 'weeks', []);
    expect(day(range.start)).toBe('2026-11-30');
    expect(range.start.getDay()).toBe(1);
    expect(range.days % 7).toBe(0);
  });
  it('reaches back for a task started earlier, but not without end', () => {
    const early = timelineSpan(item({ due: due('2026-11-03'), deadline: deadline('2026-12-20') }))!;
    expect(day(timelineRange(today, 'weeks', [early]).start)).toBe('2026-11-02');
    const ancient = timelineSpan(item({ due: due('2025-01-01'), deadline: deadline('2026-12-20') }))!;
    const range = timelineRange(today, 'weeks', [ancient]);
    expect(range.start.getDay()).toBe(1);
    expect((today.getTime() - range.start.getTime()) / 86_400_000).toBeLessThanOrEqual(133);
  });
  it('runs past the last bar, within a cap', () => {
    const late = timelineSpan(item({ due: due('2027-02-01'), deadline: deadline('2027-03-01') }))!;
    const range = timelineRange(today, 'weeks', [late]);
    expect(range.start.getTime() + (range.days - 1) * 86_400_000).toBeGreaterThan(new Date(2027, 2, 14).getTime() - 86_400_000 * 7);
    const far = timelineSpan(item({ due: null, deadline: deadline('2030-01-01') }))!;
    expect(timelineRange(today, 'quarter', [far]).days).toBeLessThanOrEqual(400);
  });
});

describe('the Timeline scale', () => {
  it('is kept with the view and reads anything unknown as weeks', () => {
    expect(timelineScale(undefined)).toBe('weeks');
    expect(timelineScale('quarter')).toBe('quarter');
    expect(timelineScale('year')).toBe('weeks');
    const view = { ...defaultViewPrefs(), calendar: { presentation: 'week' as const, futureOccurrences: false, completed: false, coloration: 'priority' as const, timelineScale: 'month' as const } };
    expect(calendarPrefs(view, 'project:p').timelineScale).toBe('month');
    expect(calendarPrefs(defaultViewPrefs(), 'project:p').timelineScale).toBeUndefined();
  });
});
