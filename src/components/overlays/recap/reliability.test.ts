import { describe, expect, it } from 'vitest';
import type { CompletedItem, Snapshot } from '@/domain/types';
import { buildRecapView, type Productivity } from './view';
import { buildStory } from './story';
import { bentoModel } from './bento';
import { comparisonStart } from '@/domain/wrapped';

/* Figures of the recap that must be true, not only plausible (2.46.1, second pass). */
const snap = (user: Record<string, unknown> = {}, projects: Record<string, unknown> = {}) =>
  ({ items: {}, projects, labels: {}, user: { id: 'u', ...user } }) as unknown as Snapshot;
let n = 0;
const done = (at: Date, extra: Partial<CompletedItem> = {}): CompletedItem => {
  n += 1;
  return {
    id: `t${n}`, task_id: `t${n}`, user_id: 'u', completed_by_uid: 'u', project_id: 'p', section_id: null, content: `Task ${n}`,
    completed_at: at.toISOString(), added_at: new Date(at.getFullYear(), 0, 1).toISOString(), priority: 1, labels: [], ...extra,
  };
};
/** One completion a day from `from` (inclusive) to `to` (exclusive). */
const daily = (from: Date, to: Date, perDay = 1) => {
  const out: CompletedItem[] = [];
  for (const d = new Date(from); d < to; d.setDate(d.getDate() + 1)) for (let i = 0; i < perDay; i += 1) out.push(done(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 10 + i)));
  return out;
};
/** The words of a slide, without its markup. */
const text = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\u00a0/g, ' ').replace(/\s+/g, ' ');
const args = (current: CompletedItem[], previous: CompletedItem[] | null, through: Date | null, snapshot = snap(), productivity: Productivity | null = null) => ({
  current, previous, snapshot, personId: 'u', year: 2026, through, productivity,
  rankName: (key: string) => key, user: { first: 'Robin', avatar: null }, site: 'example.test',
});

describe('the comparison with the year before', () => {
  it('compares the same stretch of both years when the account was created during the year before', () => {
    // Joined on 15 September 2025, one task a day in 2025 and two a day in 2026: twice as many, over the same dates.
    const joined = snap({ joined_at: '2025-09-15T09:00:00.000000Z' });
    const through = new Date(2026, 11, 8, 12);
    const before = daily(new Date(2025, 8, 15), new Date(2025, 11, 8, 12));
    const now = daily(new Date(2026, 0, 1), new Date(2026, 11, 8, 12), 2);
    const { view } = buildRecapView(args(now, before, through, joined));
    expect(view.comparison).toMatchObject({ before: before.length, since: '2026-09-15' });
    expect(view.comparison!.now / view.comparison!.before).toBe(2);
    // The year's own total is still the whole year so far.
    expect(view.total).toBe(now.length);
  });

  it('says on the slide which stretch it compares, and the figure it states is true', () => {
    const joined = snap({ joined_at: '2025-09-15T09:00:00.000000Z' });
    const through = new Date(2026, 11, 8, 12);
    const before = daily(new Date(2025, 8, 15), new Date(2025, 11, 8, 12));
    const now = daily(new Date(2026, 0, 1), new Date(2026, 11, 8, 12), 2);
    const { view } = buildRecapView(args(now, before, through, joined));
    const slide = buildStory(view, { fr: true, portrait: false }).find((s) => s.id === 'comparison')!;
    expect(text(slide.html)).toContain('2 fois plus');
    expect(text(slide.html)).toMatch(/du 15 septembre au 8 décembre 2025/);
    const pill = bentoModel(view, { fr: true }).find((c) => c.area === 't')!.pill!;
    expect(pill).toMatch(/\+100/);
    expect(pill).toMatch(/même période/);
  });

  it('is not made on a stretch too short to mean anything', () => {
    const joined = snap({ joined_at: '2025-11-25T09:00:00.000000Z' });
    const through = new Date(2026, 11, 8, 12);
    expect(comparisonStart(2026, new Date(2025, 10, 25), through)).toBeNull();
    const before = daily(new Date(2025, 10, 25), new Date(2025, 11, 8, 12));
    const now = daily(new Date(2026, 0, 1), new Date(2026, 11, 8, 12));
    expect(buildRecapView(args(now, before, through, joined)).view.comparison).toBeNull();
  });

  it('compares whole years when the account existed through all of the year before', () => {
    const old = snap({ joined_at: '2019-03-02T09:00:00.000000Z' });
    const before = daily(new Date(2025, 0, 1), new Date(2026, 0, 1));
    const now = daily(new Date(2026, 0, 1), new Date(2027, 0, 1), 2);
    const { view } = buildRecapView(args(now, before, null, old));
    expect(view.comparison).toEqual({ now: now.length, before: before.length, since: null });
    const slide = buildStory(view, { fr: false, portrait: false }).find((s) => s.id === 'comparison')!;
    expect(text(slide.html)).toContain('than last year');
  });

  it('never states a rise that only comes from a later start of the history', () => {
    // A year before that starts in July and a year that starts in January: same pace, so "about the same".
    const joined = snap({ joined_at: '2025-07-01T09:00:00.000000Z' });
    const before = daily(new Date(2025, 6, 1), new Date(2026, 0, 1));
    const now = daily(new Date(2026, 0, 1), new Date(2027, 0, 1));
    const { view } = buildRecapView(args(now, before, null, joined));
    expect(view.comparison!.now).toBe(view.comparison!.before);
    const slide = buildStory(view, { fr: true, portrait: false }).find((s) => s.id === 'comparison')!;
    expect(text(slide.html)).toContain('Exactement autant');
  });
});

describe('the goal streak', () => {
  const items = daily(new Date(2026, 0, 1), new Date(2026, 11, 8), 6);
  const streak = (count: number, start: string, end: string) => ({ count, start, end });

  it('keeps its true length when it began years ago and is still running', () => {
    const goals: Productivity['goals'] = { daily_goal: 1, max_daily_streak: streak(1100, '2023-11-04', '2026-12-08'), current_daily_streak: streak(1100, '2023-11-04', '2026-12-08') };
    const { view } = buildRecapView(args(items, null, new Date(2026, 11, 8, 12), snap(), { goals }));
    expect(view.streak).toMatchObject({ kind: 'goal', which: 'max', count: 1100, start: '2023-11-04', end: '2026-12-08' });
  });

  it('keeps its true length when it began before the year and ended during it', () => {
    const goals: Productivity['goals'] = { daily_goal: 1, max_daily_streak: streak(61, '2025-12-01', '2026-01-30') };
    const { view } = buildRecapView(args(items, null, null, snap(), { goals }));
    expect(view.streak).toMatchObject({ kind: 'goal', which: 'max', count: 61, start: '2025-12-01' });
  });

  it('uses the streak of this year, not the longest ever, when the longest ended in an earlier year', () => {
    const goals: Productivity['goals'] = {
      daily_goal: 6,
      max_daily_streak: streak(40, '2024-02-01', '2024-03-15'),
      last_daily_streak: streak(9, '2026-11-24', '2026-12-03'),
      current_daily_streak: streak(3, '2026-12-05', '2026-12-08'),
    };
    const { view } = buildRecapView(args(items, null, new Date(2026, 11, 8, 12), snap(), { goals }));
    expect(view.streak).toMatchObject({ kind: 'goal', which: 'last', count: 9 });
    const card = bentoModel(view, { fr: true }).find((c) => c.area === 'o')!;
    expect(card.title).not.toMatch(/Plus longue/);
  });

  it('uses Todoist’s count, which leaves out the days the goal ignores, never the calendar span', () => {
    // Measured on a real account: 24 Nov to 3 Dec 2026 is ten days, Todoist counts nine (a Sunday is ignored).
    const goals: Productivity['goals'] = { daily_goal: 6, ignore_days: [0], max_daily_streak: streak(9, '2026-11-24', '2026-12-03') };
    const { view } = buildRecapView(args(items, null, new Date(2026, 11, 8, 12), snap(), { goals }));
    expect(view.streak?.count).toBe(9);
  });
});

describe('the goal days', () => {
  it('leaves out the weekdays the goal ignores', () => {
    // A task every weekday of March 2026, none at the weekend, Saturday and Sunday ignored.
    const items = daily(new Date(2026, 2, 1), new Date(2026, 3, 1)).filter((item) => ![0, 6].includes(new Date(item.completed_at).getDay()));
    const { view } = buildRecapView(args(items, null, new Date(2026, 2, 31, 20), snap(), { goals: { daily_goal: 1, ignore_days: [0, 6] } }));
    const weekdays = Array.from({ length: 90 }, (_, i) => new Date(2026, 0, 1 + i)).filter((d) => ![0, 6].includes(d.getDay())).length;
    expect(view.goal?.days).toHaveLength(weekdays);
    expect(view.goal?.reached).toBe(22);
  });

  it('reads Sunday written as 7 as Sunday too', () => {
    const items = daily(new Date(2026, 0, 1), new Date(2026, 0, 31));
    const { view } = buildRecapView(args(items, null, new Date(2026, 0, 31, 20), snap(), { goals: { daily_goal: 1, ignore_days: [7] } }));
    expect(view.goal?.days).toHaveLength(31 - 4);
  });
});

describe('a history that is not complete in every detail', () => {
  it('keeps the priority chart when a handful of completions have no priority', () => {
    const items = [...daily(new Date(2026, 0, 1), new Date(2026, 6, 1)), done(new Date(2026, 5, 2), { priority: undefined, labels: undefined })];
    const { view } = buildRecapView(args(items, null, null));
    expect(view.total).toBe(items.length);
    expect(view.priorities?.reduce((a, b) => a + b, 0)).toBe(items.length - 1);
  });

  it('drops the priority chart when too many completions have none', () => {
    const items = [...daily(new Date(2026, 0, 1), new Date(2026, 0, 31)), ...daily(new Date(2026, 1, 1), new Date(2026, 1, 3)).map((item) => ({ ...item, priority: undefined }))];
    expect(buildRecapView(args(items, null, null)).view.priorities).toBeNull();
  });

  it('names an archived project and ranks it', () => {
    const items = daily(new Date(2026, 0, 1), new Date(2026, 3, 1)).map((item) => ({ ...item, project_id: 'gone' }));
    const { view } = buildRecapView({ ...args(items, null, null, snap({}, {})), archivedProjects: { gone: { id: 'gone', name: 'Déménagement', color: 'blue' } } } as never);
    expect(view.projects[0]).toMatchObject({ name: 'Déménagement', count: items.length });
  });

  it('does not count the occurrences of a task without its creation date in the longest wait', () => {
    const items = [...daily(new Date(2026, 0, 1), new Date(2026, 0, 10)), done(new Date(2026, 5, 2), { added_at: undefined, history_only: true })];
    const { view } = buildRecapView(args(items, null, null));
    expect(view.oldest.length).toBeGreaterThan(0);
  });
});

it('keeps every slide free of broken values with these histories', () => {
  const joined = snap({ joined_at: '2025-09-15T09:00:00.000000Z' });
  const through = new Date(2026, 11, 8, 12);
  const before = daily(new Date(2025, 8, 15), new Date(2025, 11, 8, 12));
  const now = daily(new Date(2026, 0, 1), new Date(2026, 11, 8, 12), 2);
  const goals: Productivity['goals'] = { daily_goal: 2, ignore_days: [0], current_daily_streak: { count: 1100, start: '2023-11-04', end: '2026-12-08' } };
  const { view } = buildRecapView(args(now, before, through, joined, { goals }));
  for (const fr of [false, true]) {
    for (const slide of buildStory(view, { fr, portrait: false })) expect(slide.html + slide.summary).not.toMatch(/undefined|NaN|Invalid|null/);
    for (const card of bentoModel(view, { fr })) expect(JSON.stringify(card)).not.toMatch(/undefined|NaN|Invalid/);
  }
});
