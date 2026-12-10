import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./client', () => ({ request: vi.fn(), ApiError: class ApiError extends Error { constructor(m: string, readonly status: number) { super(m); } } }));
vi.mock('@/lib/accountWatch', () => ({ accountOnDevice: () => 'account-1' }));

import { request, ApiError } from './client';
import { invalidateHistory } from './sharedRead';
import { fetchActivityPage, isPlanRefusal, MAX_PAGES, PAGE_SIZE } from './activity';

beforeEach(() => { invalidateHistory(); vi.mocked(request).mockReset(); });

describe('reading the activity log', () => {
  it('asks for one bounded page and passes the filters to Todoist', async () => {
    vi.mocked(request).mockResolvedValue({ results: [{ id: '1', object_type: 'item', object_id: 't', event_type: 'added', event_date: 'x' }], next_cursor: 'c2' });
    const page = await fetchActivityPage({ objectType: 'task', objectId: 't', eventType: 'completed', since: '2026-12-01T00:00:00.000Z' }, null);
    const call = vi.mocked(request).mock.calls[0];
    expect(call[0]).toBe('/activities');
    expect(call[1]?.query).toMatchObject({ object_type: 'task', object_id: 't', event_type: 'completed', date_from: '2026-12-01T00:00:00.000Z', limit: PAGE_SIZE, cursor: undefined });
    expect(page.next).toBe('c2');
    expect(page.events[0].object_type).toBe('task');
  });

  it('shares identical reads that are in flight or recent, and reads each page once', async () => {
    vi.mocked(request).mockResolvedValue({ results: [], next_cursor: null });
    await Promise.all([fetchActivityPage({}, null), fetchActivityPage({}, null), fetchActivityPage({}, null)]);
    await fetchActivityPage({}, null);
    expect(request).toHaveBeenCalledTimes(1);
    await fetchActivityPage({}, 'next');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('never walks more than a handful of pages and treats a plan refusal as such', () => {
    expect(PAGE_SIZE * MAX_PAGES).toBeLessThanOrEqual(200);
    expect(isPlanRefusal(new ApiError('no', 403))).toBe(true);
    expect(isPlanRefusal(new ApiError('boom', 500))).toBe(false);
  });
});
