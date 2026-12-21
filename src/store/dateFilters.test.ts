import { describe, it, expect, vi } from 'vitest';
import { applyFilters, countActiveFilters } from './selectors';
import { defaultFilters, emptySnapshot } from '@/domain/types';
import { item } from '@/test/items';

describe('date filters in lists', () => {
  it('keeps an ancestor of a matching subtask and counts each filter', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 15, 12));
    const parent = item({ id: 'parent', due: null });
    const child = item({ id: 'child', parent_id: 'parent', due: { date: '2026-12-15', timezone: null, string: 'today', lang: 'en', is_recurring: false } });
    const filters = { ...defaultFilters('project:x'), date: 'today' as const, created: 'all' as const };
    expect(applyFilters([parent], filters, emptySnapshot(), id => id === 'parent' ? [child] : []).map(x => x.id)).toEqual(['parent']);
    expect(applyFilters([parent], { ...filters, showSubtasks: false }, emptySnapshot(), id => id === 'parent' ? [child] : [])).toEqual([]);
    expect(countActiveFilters(filters)).toBe(1);
    expect(applyFilters([parent], { ...filters, labels: ['work'] }, emptySnapshot(), id => id === 'parent' ? [child] : [])).toEqual([]);
    expect(applyFilters([parent], { ...filters, labels: ['work'] }, emptySnapshot(), id => id === 'parent' ? [{ ...child, labels: ['work'] }] : []).map(x => x.id)).toEqual(['parent']);
    vi.useRealTimers();
  });
});
