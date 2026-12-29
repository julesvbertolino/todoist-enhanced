import { describe, expect, it } from 'vitest';
import { mergePreferenceChanges } from '@/lib/mergeChanges';

describe('concurrent preference edits', () => {
  it('preserves independent fields and nested view edits', () => {
    const base = { clock: false, theme: 'light', views: { inbox: { sort: 'date', group: 'none' } } };
    const local = { ...base, clock: true, views: { inbox: { sort: 'priority', group: 'none' } } };
    const remote = { ...base, theme: 'dark', views: { inbox: { sort: 'date', group: 'project' } } };
    expect(mergePreferenceChanges(base, local, remote)).toEqual({ clock: true, theme: 'dark', views: { inbox: { sort: 'priority', group: 'project' } } });
  });
  it('retains explicit deletions and resolves conflicting edits locally', () => {
    expect(mergePreferenceChanges({ views: { a: 1, b: 1 } }, { views: { b: 2 } }, { views: { a: 3, b: 4, c: 5 } })).toEqual({ views: { b: 2, c: 5 } });
  });
});

it('keeps edits and deletions from another window while appending a task', () => {
  const base = { items: { a: { text: 'a' }, b: { text: 'b' }, c: { text: 'c' } } };
  const local = { items: { ...base.items, b: { text: 'b' }, d: { text: 'new' } } };
  const remote = { items: { c: { text: 'edited' } } };
  expect(mergePreferenceChanges<Record<string, unknown>>(base, local, remote))
    .toStrictEqual({ items: { c: { text: 'edited' }, d: { text: 'new' } } });
});
