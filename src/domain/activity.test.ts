import { describe, expect, it } from 'vitest';
import {
  changesOf, dayKey, groupByDay, groupByObject, mergePages, normalise, queryFor, NO_FILTERS, subjectOf, viaOf,
  type ActivityEvent,
} from './activity';

const event = (over: Partial<ActivityEvent> & { id: string }): ActivityEvent => ({
  object_type: 'task', object_id: 't1', event_type: 'updated', event_date: '2026-12-10T10:00:00.000Z', ...over,
});

describe('activity log domain', () => {
  it('turns the toolbar into API terms, with a request key that does not move within the hour', () => {
    const now = Date.parse('2026-12-10T10:20:00Z');
    expect(queryFor({ parentProjectId: 'p' }, { kind: 'completed', person: 'u1', period: '7d' }, now)).toEqual({
      parentProjectId: 'p', eventType: 'completed', initiatorId: 'u1', since: '2026-12-03T10:00:00.000Z',
    });
    expect(queryFor({}, { ...NO_FILTERS, kind: 'comment', period: 'all' }, now)).toEqual({ objectType: 'comment' });
    expect(queryFor({}, NO_FILTERS, now)).toEqual(queryFor({}, NO_FILTERS, now + 20 * 60_000));
  });

  it('reads old and new object vocabularies as one', () => {
    expect(normalise(event({ id: 'a', object_type: 'item' as never })).object_type).toBe('task');
    expect(normalise(event({ id: 'a', object_type: 'note' as never })).object_type).toBe('comment');
  });

  it('shows each event once when a page is repeated', () => {
    const a = event({ id: 'a' }); const b = event({ id: 'b' });
    expect(mergePages([a], [a, b]).map((e) => e.id)).toEqual(['a', 'b']);
  });

  it('reads what changed from the new and old values', () => {
    const e = event({ id: 'x', extra_data: { content: 'New', last_content: 'Old', due_date: '2026-12-12', last_due_date: null, responsible_uid: 'u2', last_responsible_uid: null } });
    expect(changesOf(e, (id) => `@${id}`)).toEqual([
      { field: 'content', from: 'Old', to: 'New' },
      { field: 'due', from: null, to: '2026-12-12' },
      { field: 'assignee', from: null, to: '@u2' },
    ]);
    expect(changesOf(event({ id: 'y', extra_data: { content: 'Same', last_content: 'Same' } }), String)).toEqual([]);
    expect(subjectOf(e)).toBe('New');
    expect(viaOf(event({ id: 'v', extra_data: { client: ' Claude ' } }))).toBe('Claude');
    expect(viaOf(e)).toBeNull();
    expect(subjectOf(event({ id: 'z', extra_data: { content: '[Systemist](https://example.com/x)' } }))).toBe('Systemist');
  });

  it('cuts events into local days and a day into tasks, a comment going with its task', () => {
    const events = [
      event({ id: '1', event_date: '2026-12-10T12:00:00' }),
      event({ id: '2', event_date: '2026-12-10T09:00:00', object_type: 'comment', object_id: 'c1', parent_item_id: 't1' }),
      event({ id: '3', event_date: '2026-12-09T09:00:00', object_id: 't2' }),
    ];
    expect(dayKey('2026-12-10T12:00:00')).toBe('2026-12-10');
    const days = groupByDay(events);
    expect(days.map((d) => d.events.length)).toEqual([2, 1]);
    const groups = groupByObject(days[0].events);
    expect(groups).toHaveLength(1);
    expect(groups[0].events.map((e) => e.id)).toEqual(['1', '2']);
  });
});
