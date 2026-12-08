import { describe, expect, it } from 'vitest';
import type { CompletedItem, Snapshot } from '@/domain/types';
import { buildRecapView } from './view';
import { buildStory } from './story';
import { bentoModel } from './bento';
import { shares } from './markup';
import { roughPerDay } from './view';

/* Figures the recap states, checked against what they claim to be (2.46.1). */
const user = (extra: Record<string, unknown> = {}) => ({ id: 'u', ...extra });
const snap = (extra: Record<string, unknown> = {}) => ({ items: {}, projects: {}, labels: {}, user: user(extra) }) as unknown as Snapshot;
const done = (n: number, year: number, month: number, day: number, priority: 1 | 2 | 3 | 4 = 1): CompletedItem => ({
  id: `t${n}`, task_id: `t${n}`, user_id: 'u', completed_by_uid: 'u', project_id: 'p', section_id: null, content: `Task ${n}`,
  completed_at: new Date(year, month, day, 10).toISOString(), added_at: new Date(year, month, 1).toISOString(), priority, labels: [],
});
const args = (current: CompletedItem[], previous: CompletedItem[] | null, through: Date | null, snapshot = snap()) => ({
  current, previous, snapshot, personId: 'u', year: 2026, through, productivity: null as never,
  rankName: (key: string) => key, user: { first: 'Robin', avatar: null }, site: 'example.test',
});

describe('an account that joined during the year', () => {
  // Joined on 1 October 2026: 92 days to the end of the year, not 365.
  const joined = snap({ joined_at: '2026-10-01T09:00:00.000000Z' });
  const october = Array.from({ length: 92 }, (_, i) => done(i, 2026, 9, 1 + i));

  it('averages over the days the account existed, not the whole year', () => {
    const { view } = buildRecapView(args(october, null, null, joined));
    expect(view.total).toBe(92);
    expect(view.elapsedDays).toBe(92);
    expect(view.total / view.elapsedDays).toBe(1);
  });

  it('counts goal days only from the day the account was created', () => {
    const { view } = buildRecapView({ ...args(october, null, null, joined), productivity: { goals: { daily_goal: 1 } } });
    expect(view.goal?.days).toHaveLength(92);
    expect(view.goal?.reached).toBe(92);
  });

  it('averages each weekday over the weekdays the account existed', () => {
    const { view } = buildRecapView(args(october, null, null, joined));
    // One task every day since joining: every weekday averages exactly 1.
    for (const average of view.weekdayAverages) expect(average).toBeCloseTo(1, 5);
  });

  it('compares with a year the account only partly covered over the dates it covered, never the whole year', () => {
    const late2025 = snap({ joined_at: '2025-09-15T09:00:00.000000Z' });
    const now = Array.from({ length: 300 }, (_, i) => done(i, 2026, i % 12, 1 + (i % 25)));
    const before = Array.from({ length: 60 }, (_, i) => done(1000 + i, 2025, 9 + (i % 3), 1 + (i % 25)));
    const { view } = buildRecapView(args(now, before, null, late2025));
    // 2025 from 15 September only: 2026 is compared from 15 September too, not from January.
    expect(view.comparison?.since).toBe('2026-09-15');
    expect(view.comparison?.now).toBe(now.filter((item) => new Date(item.completed_at) >= new Date(2026, 8, 15)).length);
  });

  it('still compares when the account existed for the whole of the year before', () => {
    const old = snap({ joined_at: '2019-03-02T09:00:00.000000Z' });
    const now = Array.from({ length: 30 }, (_, i) => done(i, 2026, i % 12, 3));
    const before = Array.from({ length: 20 }, (_, i) => done(100 + i, 2025, i % 12, 3));
    expect(buildRecapView(args(now, before, null, old)).view.comparison).toEqual({ now: 30, before: 20, since: null });
  });
});

describe('the figures of the share image', () => {
  it('does not present the daily average as an average over active days', () => {
    // 100 tasks over 365 days, all done on 10 active days.
    const items = Array.from({ length: 100 }, (_, i) => done(i, 2026, i % 10, 5));
    const { view } = buildRecapView(args(items, null, null));
    expect(view.activeDays).toBe(10);
    const card = bentoModel(view, { fr: false }).find((c) => c.area === 's')!;
    expect(card.value).toBe('0.3');
    // "0.3 tasks, over 10 active days" would mean 3 tasks in total.
    expect(card.sub).not.toMatch(/over 10 active days/);
    expect(card.sub).toContain('365');
  });
});

describe('the share of important tasks', () => {
  it('states the same percentage as the P1 and P2 shares drawn under it', () => {
    // One P2, one P3, one P4: the legend reads P2 · 34 %, so the headline must too.
    const items = [done(1, 2026, 0, 2, 3), done(2, 2026, 0, 3, 2), done(3, 2026, 0, 4, 1)];
    const { view } = buildRecapView(args(items, null, null));
    const legend = shares(view.priorities!);
    expect(view.focus).toBe(legend[0] + legend[1]);
  });
});

describe('the longest goal streak', () => {
  // Jules' rule (8 Dec. 2026): the streak running or ending in the year, with its whole length.
  it('keeps its whole length when it began in the year before', () => {
    const productivity = { goals: { daily_goal: 1, max_daily_streak: { count: 61, start: '2025-12-01', end: '2026-01-30' } } };
    const items = Array.from({ length: 40 }, (_, i) => done(i, 2026, 0, 1 + (i % 30)));
    const { view } = buildRecapView({ ...args(items, null, null), productivity });
    expect(view.streak).toMatchObject({ kind: 'goal', count: 61, start: '2025-12-01', end: '2026-01-30' });
  });

  it('keeps it when it went on into the next year', () => {
    const productivity = { goals: { daily_goal: 1, max_daily_streak: { count: 16, start: '2026-12-20', end: '2027-01-04' } } };
    const items = Array.from({ length: 40 }, (_, i) => done(i, 2026, 11, 1 + (i % 28)));
    const { view } = buildRecapView({ ...args(items, null, null), productivity });
    expect(view.streak).toMatchObject({ kind: 'goal', count: 16, start: '2026-12-20', end: '2027-01-04' });
  });

  it('keeps a streak that lies within the year as Todoist gives it', () => {
    const productivity = { goals: { daily_goal: 1, max_daily_streak: { count: 12, start: '2026-03-01', end: '2026-03-12' } } };
    const items = Array.from({ length: 40 }, (_, i) => done(i, 2026, 2, 1 + (i % 28)));
    const { view } = buildRecapView({ ...args(items, null, null), productivity });
    expect(view.streak).toMatchObject({ kind: 'goal', count: 12, start: '2026-03-01', end: '2026-03-12' });
  });

  it('leaves out a streak that ended before the year', () => {
    const productivity = { goals: { daily_goal: 1, max_daily_streak: { count: 12, start: '2025-03-01', end: '2025-03-12' } } };
    const items = Array.from({ length: 40 }, (_, i) => done(i, 2026, 2, 1 + (i % 28)));
    const { view } = buildRecapView({ ...args(items, null, null), productivity });
    expect(view.streak?.kind).toBe('active');
  });
});

describe('the text offered for X', () => {
  it('does not round a fraction of a task a day up to one', () => {
    expect(roughPerDay(100, 365, 'en-GB')).toBe('0.3');
    expect(roughPerDay(100, 365, 'fr-FR')).toBe('0,3');
    expect(roughPerDay(1000, 365, 'en-GB')).toBe('3');
  });
});

it('keeps every slide free of broken values with an account that joined this year', () => {
  const joined = snap({ joined_at: '2026-10-01T09:00:00.000000Z' });
  const items = Array.from({ length: 50 }, (_, i) => done(i, 2026, 9 + (i % 3), 1 + (i % 28)));
  const { view } = buildRecapView({ ...args(items, null, null, joined), productivity: { goals: { daily_goal: 2 } } });
  for (const fr of [false, true]) for (const slide of buildStory(view, { fr, portrait: false })) expect(slide.html + slide.summary).not.toMatch(/undefined|NaN|Invalid/);
});
