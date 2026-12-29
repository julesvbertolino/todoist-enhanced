import { item } from '@/test/items';
import { describe, expect, it } from 'vitest';
import { workspaceTaskCounts, elapsed, weeklyCompletions, WORKSPACE_FRESH_MS, WORKSPACE_GAP_MS, workspaceRefreshDelay, workspaceSignature } from './workspaceStats';

const now = new Date(2026, 9, 22, 12);
describe('elapsed', () => {
  it('names the two largest units', () => {
    expect(elapsed(new Date(2024, 3, 10), now, 'en', 'today')).toBe('2 years, 6 months');
    expect(elapsed(new Date(2026, 6, 10), now, 'en', 'today')).toBe('3 months, 12 days');
    expect(elapsed(new Date(2026, 9, 17), now, 'en', 'today')).toBe('5 days');
  });
  it('says today for a project opened today or in the future', () => {
    expect(elapsed(new Date(2026, 9, 22, 8), now, 'en', 'today')).toBe('today');
    expect(elapsed(new Date(2027, 0, 1), now, 'en', 'today')).toBe('today');
  });
});
describe('weeklyCompletions', () => {
  it('buckets by seven-day span, oldest first, and ignores older ones', () => {
    const result = weeklyCompletions([
      { project_id: 'a', completed_at: new Date(2026, 9, 22, 9).toISOString() },
      { project_id: 'a', completed_at: new Date(2026, 9, 15, 9).toISOString() },
      { project_id: 'a', completed_at: new Date(2026, 6, 1).toISOString() },
    ], now);
    expect(result.a).toEqual([0, 0, 0, 0, 0, 0, 1, 1]);
  });
});

describe('My projects refresh (#527)', () => {
  const items = { a: { checked: false, project_id: 'p', due: { date: '2026-12-08' } }, b: { checked: false, project_id: 'p', due: null } };
  const projects = { p: { is_archived: false, workspace_id: null } };
  const t0 = 1_000_000_000;

  it('keeps the same signature when a sync brings nothing new', () => {
    const before = workspaceSignature(items, projects);
    expect(workspaceSignature({ b: { ...items.b }, a: { ...items.a } }, { p: { ...projects.p } })).toBe(before);
  });
  it('changes the signature when a task is completed, added, deleted or moves to its next date', () => {
    const before = workspaceSignature(items, projects);
    expect(workspaceSignature({ ...items, a: { ...items.a, checked: true } }, projects)).not.toBe(before);
    expect(workspaceSignature({ ...items, c: { checked: false, project_id: 'p', due: null } }, projects)).not.toBe(before);
    expect(workspaceSignature({ a: items.a }, projects)).not.toBe(before);
    expect(workspaceSignature({ ...items, a: { ...items.a, due: { date: '2026-12-15' } } }, projects)).not.toBe(before);
    expect(workspaceSignature(items, { p: { is_archived: true, workspace_id: null } })).not.toBe(before);
  });
  it('reads at once with nothing saved, or when what is saved is old', () => {
    expect(workspaceRefreshDelay(undefined, t0, false)).toBe(0);
    expect(workspaceRefreshDelay(t0 - WORKSPACE_FRESH_MS, t0, false)).toBe(0);
    expect(workspaceRefreshDelay(t0 + 5_000, t0, false)).toBe(0);
  });
  it('does not read again on a sync that changed nothing', () => {
    expect(workspaceRefreshDelay(t0 - 45_000, t0, false)).toBeNull();
    expect(workspaceRefreshDelay(t0 - WORKSPACE_FRESH_MS + 1, t0, false)).toBeNull();
  });
  it('reads a change at most once a minute', () => {
    expect(workspaceRefreshDelay(t0 - WORKSPACE_GAP_MS, t0, true)).toBe(0);
    expect(workspaceRefreshDelay(t0 - 20_000, t0, true)).toBe(WORKSPACE_GAP_MS - 20_000);
  });
  it('makes an hour of idle syncs cost one read instead of eighty', () => {
    let fetchedAt: number | undefined;
    let reads = 0;
    for (let at = t0; at < t0 + 3_600_000; at += 45_000) {
      if (workspaceRefreshDelay(fetchedAt, at, false) === 0) { reads += 1; fetchedAt = at; }
    }
    expect(reads).toBe(Math.ceil(3_600_000 / WORKSPACE_FRESH_MS));
  });
});

it('separates local project counts and ignores deleted tasks and open headings', () => {
  const counts = workspaceTaskCounts({
    a: item(), b: item({ checked: true }), c: item({ content: '* Note' }),
    d: item({ is_deleted: true, checked: true }), e: item({ project_id: 'archived' }),
  });
  expect(counts.get('inbox')).toEqual({ open: 1, done: 1 });
  expect(counts.get('archived')).toEqual({ open: 1, done: 0 });
});
