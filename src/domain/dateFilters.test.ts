import { describe, expect, it } from 'vitest';
import { matchesCreatedFilter, matchesDateFilter } from './dateFilters';

const now = new Date(2026, 11, 15, 12);
describe('view date filters', () => {
  it('distinguishes no date, overdue and inclusive future periods', () => {
    expect(matchesDateFilter(null, 'all', now)).toBe(true);
    expect(matchesDateFilter(null, 'none', now)).toBe(true);
    expect(matchesDateFilter(null, 'today', now)).toBe(false);
    expect(matchesDateFilter('2026-12-14', 'overdue', now)).toBe(true);
    expect(matchesDateFilter('2026-12-21', 'next7', now)).toBe(true);
    expect(matchesDateFilter('2026-12-22', 'next7', now)).toBe(false);
    expect(matchesDateFilter('2026-12-01', 'month', now)).toBe(true);
  });
  it('honours Sunday or Monday as the start of the week', () => {
    expect(matchesDateFilter('2026-12-13', 'week', now, 7)).toBe(true);
    expect(matchesDateFilter('2026-12-13', 'week', now, 1)).toBe(false);
  });
  it('does not drop missing creation dates until a period is active', () => {
    expect(matchesCreatedFilter(null, 'all', now)).toBe(true);
    expect(matchesCreatedFilter(null, 'today', now)).toBe(false);
    expect(matchesCreatedFilter('2026-12-10T12:00:00', 'last7', now)).toBe(true);
    expect(matchesCreatedFilter('2026-12-01T12:00:00', 'last7', now)).toBe(false);
  });
});
