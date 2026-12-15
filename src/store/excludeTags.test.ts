import { describe, expect, it } from 'vitest';
import { applyFilters, countActiveFilters } from './selectors';
import { defaultFilters, emptySnapshot } from '@/domain/types';
import { hydratePreferences, viewPrefs } from './prefs';
import { cloneSettings } from '@/domain/projectViews';
import { item } from '@/test/items';

const snapshot = emptySnapshot();
const tasks = [
  item({ id: 'plain', labels: [] }),
  item({ id: 'waiting', labels: ['waiting'] }),
  item({ id: 'someday', labels: ['Someday', 'home'] }),
  item({ id: 'home', labels: ['home'] }),
];
const run = (patch: Partial<ReturnType<typeof defaultFilters>>) =>
  applyFilters(tasks, { ...defaultFilters('project:x'), ...patch }, snapshot, () => []).map((t) => t.id);

describe('exclude tags (#606)', () => {
  it('hides a task carrying any excluded tag, case-insensitively, and keeps untagged ones', () => {
    expect(run({ excludeLabels: ['waiting', 'someday'] })).toEqual(['plain', 'home']);
  });
  it('is off when absent or empty (preferences saved before the option)', () => {
    expect(run({})).toHaveLength(4);
    expect(run({ excludeLabels: [] })).toHaveLength(4);
  });
  it('combines with inclusion: keep home, hide waiting/someday', () => {
    expect(run({ labels: ['home'], excludeLabels: ['someday'] })).toEqual(['home']);
  });
  it('exclusion wins if a tag is somehow in both', () => {
    expect(run({ labels: ['waiting'], excludeLabels: ['waiting'] })).toEqual([]);
  });
  it('counts as one active filter', () => {
    expect(countActiveFilters({ ...defaultFilters('project:x'), excludeLabels: ['a', 'b'] })).toBe(1);
  });
  it('survives hydration and cloning, and old saved views still load', () => {
    const prefs = hydratePreferences({ views: { 'project:x': { filters: { excludeLabels: ['waiting'] } }, 'project:y': { filters: { labels: ['a'] } } } }, 'en');
    expect(viewPrefs(prefs, 'project:x').filters.excludeLabels).toEqual(['waiting']);
    expect(viewPrefs(prefs, 'project:y').filters.excludeLabels).toBeUndefined();
    expect(cloneSettings(viewPrefs(prefs, 'project:x')).filters.excludeLabels).toEqual(['waiting']);
  });
});
