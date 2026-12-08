import { describe, expect, it } from 'vitest';
import type { CompletedItem, Snapshot } from '@/domain/types';
import { buildRecapView } from './view';
import { buildStory } from './story';
import { bentoModel } from './bento';

const snapshot = { items: {}, projects: {}, user: { id: 'u' } } as unknown as Snapshot;
const done = (n: number, year: number, month: number, day: number, hour = 10): CompletedItem => ({
  id: `t${n}`, task_id: `t${n}`, user_id: 'u', completed_by_uid: 'u', project_id: 'p', section_id: null, content: `Task ${n}`,
  completed_at: new Date(year, month, day, hour).toISOString(), added_at: new Date(year, month, 1).toISOString(),
});
const spread = (year: number, count: number, until = 11) => Array.from({ length: count }, (_, i) => done(i, year, i % (until + 1), 1 + (i % 10), 8 + (i % 10)));
const args = (current: CompletedItem[], previous: CompletedItem[] | null, through: Date | null) => ({
  current, previous, snapshot, personId: 'u', year: 2026, through, productivity: null,
  rankName: (key: string) => key, user: { first: 'Robin', avatar: null }, site: 'example.test',
});

describe('the recap built from what was read (#444)', () => {
  it('compares a year in progress with the same dates of the year before, on elapsed days', () => {
    const today = new Date(2026, 5, 15);
    const { view } = buildRecapView(args(spread(2026, 60, 5), spread(2025, 40, 5), today));
    expect(view.partial).toBe(true);
    expect(view.elapsedDays).toBe(166);
    expect(view.total).toBe(60);
    expect(view.comparison?.before).toBe(40);
    expect(view.weekdayAverages).toHaveLength(7);
  });

  it('builds every slide as markup with a summary for screen readers', () => {
    const { view } = buildRecapView(args(spread(2026, 200), spread(2025, 150), null));
    for (const portrait of [false, true]) for (const fr of [false, true]) {
      const slides = buildStory(view, { fr, portrait });
      expect(slides.length).toBeGreaterThanOrEqual(7);
      expect(slides[0].wash).toBe(true);
      expect(slides.at(-1)!.id).toBe('share');
      for (const slide of slides) {
        expect(slide.summary.length).toBeGreaterThan(0);
        expect(slide.html).not.toMatch(/undefined|NaN|\[object Object\]/);
      }
    }
  });

  it('leaves the comparison out rather than inventing one', () => {
    const { view } = buildRecapView(args(spread(2026, 50), null, null));
    expect(view.comparison).toBeNull();
    expect(buildStory(view, { fr: false, portrait: false }).some((slide) => slide.id === 'comparison')).toBe(false);
  });

  it('keeps a comparison when some completions have no known completer, since both years drop the same kind', () => {
    const noOwner = { ...done(999, 2026, 3, 2), completed_by_uid: undefined } as unknown as CompletedItem;
    const { view, excluded } = buildRecapView(args([...spread(2026, 50), noOwner], spread(2025, 40), null));
    expect(excluded).toBe(1);
    expect(view.comparison?.before).toBe(40);
  });

  it('says an identical year is identical, never "within 1 %"', () => {
    const { view } = buildRecapView(args(spread(2026, 60), spread(2025, 60), null));
    const slide = buildStory(view, { fr: false, portrait: false }).find((s) => s.id === 'comparison')!;
    expect(slide.html).toContain('Exactly the same');
    expect(slide.html).not.toContain('within 1%');
  });

  it('draws no arc for a project that rounds to 0 %', () => {
    const base = buildRecapView(args(spread(2026, 100), null, null)).view;
    const view = { ...base, total: 1000, projects: [996, 2, 1, 1].map((count, i) => ({ name: `P${i}`, count, color: '#d1453b' })) };
    const html = buildStory(view, { fr: false, portrait: false }).find((s) => s.id === 'project')!.html;
    expect(html).not.toMatch(/stroke-dasharray="-/);
  });

  it('uses the singular for one task and one day, in both languages', () => {
    const { view } = buildRecapView(args(spread(2026, 3), null, null));
    const one = { ...view, bestDay: { date: '2026-02-02', count: 1 }, excluded: 1 };
    for (const slide of buildStory(one, { fr: true, portrait: false })) expect(slide.html + slide.summary).not.toMatch(/\b1 (tâches|jours|points)\b/);
    for (const slide of buildStory(one, { fr: false, portrait: false })) expect(slide.html + slide.summary).not.toMatch(/\b1 (tasks|days|points)\b/);
  });

  it('never leaves a card of the picture empty, even with no karma, streak, priorities or long wait', () => {
    const { view } = buildRecapView(args(spread(2026, 120), spread(2025, 100), null));
    const bare = { ...view, karma: null, streak: null, priorities: null, oldest: [] as typeof view.oldest, bestDay: null };
    const cards = bentoModel(bare, { fr: false });
    expect(cards).toHaveLength(8);
    for (const card of cards) { expect(card.title.length).toBeGreaterThan(0); expect(card.value.length).toBeGreaterThan(0); }
  });

  it('writes the percentage the way the language does, in the picture', () => {
    const { view } = buildRecapView(args(spread(2026, 100), spread(2025, 50), null));
    expect(bentoModel(view, { fr: false }).find((c) => c.area === 't')!.pill).toBe('+100% vs 2025');
    expect(bentoModel(view, { fr: true }).find((c) => c.area === 't')!.pill).toBe('+100\u00a0% vs 2025');
  });

  it('reads a goal streak given with a time, and survives it', () => {
    const productivity = { goals: { daily_goal: 3, max_daily_streak: { count: 12, start: '2026-03-01T00:00:00Z', end: '2026-03-12T23:59:59Z' } } };
    const { view } = buildRecapView({ ...args(spread(2026, 120), null, null), productivity });
    expect(view.streak).toMatchObject({ kind: 'goal', start: '2026-03-01', end: '2026-03-12' });
    for (const fr of [false, true]) for (const slide of buildStory(view, { fr, portrait: false })) expect(slide.html).not.toMatch(/Invalid|undefined|NaN/);
  });
});
