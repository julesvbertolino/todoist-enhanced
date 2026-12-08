import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./client')>()),
  request: vi.fn(),
}));

import { ApiError, request } from './client';
import { fetchCompleted, readSteps, windowsOf } from './completed';
import type { CompletedItem } from '@/domain/types';

const sent = vi.mocked(request);
const done = (id: string, at: string) => ({ id, task_id: id, completed_at: at }) as CompletedItem;
const DAY = 24 * 3600_000;

beforeEach(() => { sent.mockReset(); });

describe('the period asked of Todoist (#131)', () => {
  it('is sent as exact instants, so a single day is not an empty window', async () => {
    sent.mockResolvedValue({ items: [] } as never);
    const since = new Date(2026, 8, 29, 0, 0, 0, 0);
    const until = new Date(2026, 8, 29, 23, 59, 59, 999);

    await fetchCompleted(since, until);

    const { query } = sent.mock.calls[0][1] as { query: Record<string, string> };
    expect(query.since).toBe(since.toISOString());
    expect(query.until).toBe(until.toISOString());
    expect(query.since).toMatch(/T.*Z$/);
    expect(new Date(query.until).getTime() - new Date(query.since).getTime()).toBeGreaterThan(23 * 3600_000);
  });
});

describe('windowsOf (#131)', () => {
  const since = new Date(2026, 0, 1);
  const until = new Date(2026, 11, 31, 23, 59, 59, 999);

  it('covers the period with no gap, starting at its start and ending at its end', () => {
    const windows = windowsOf(since, until, 89);
    expect(windows[0].since).toEqual(since);
    expect(windows.at(-1)!.until).toEqual(until);
    for (let at = 1; at < windows.length; at += 1) {
      expect(windows[at].since).toEqual(windows[at - 1].until);
    }
  });

  it('never makes a window longer than asked', () => {
    for (const window of windowsOf(since, until, 89)) {
      const days = (window.until.getTime() - window.since.getTime()) / DAY;
      expect(days).toBeLessThanOrEqual(89.05);
    }
  });

  it('makes one window of a short period', () => {
    const day = windowsOf(new Date(2026, 8, 29), new Date(2026, 8, 29, 23, 59, 59, 999), 89);
    expect(day).toHaveLength(1);
  });
});

describe('a completion on the boundary of two windows', () => {
  it('is counted once', async () => {
    const since = new Date(2026, 0, 1);
    const until = new Date(2026, 6, 1);
    sent.mockResolvedValue({ items: [done('t1', '2026-03-31T12:00:00.000Z')] } as never);

    const items = await fetchCompleted(since, until);

    expect(sent.mock.calls.length).toBeGreaterThan(1);
    expect(items).toHaveLength(1);
  });
});

describe('completions of recurring tasks (#331)', () => {
  const since = new Date(2026, 8, 1);
  const until = new Date(2026, 8, 7, 23, 59, 59, 999);
  const entry = (task: string, at: string, recurring: boolean) => ({
    id: `c-${task}-${at}`, task_id: task, user_id: 'u', project_id: 'p', section_id: null, content: task, completed_at: at,
    item_object: { priority: 4, labels: ['quick'], added_at: '2025-01-01T10:00:00Z', due: { is_recurring: recurring } },
  });

  it('are not asked for unless the page wants them', async () => {
    sent.mockResolvedValue({ items: [] } as never);
    await fetchCompleted(since, until);
    expect(sent.mock.calls.map((call) => call[0])).toEqual(['/tasks/completed/by_completion_date']);
  });

  it('are added, each occurrence once, next to the plain completions', async () => {
    sent.mockImplementation((async (path: string, init: { query: { offset?: number } }) => {
      if (path === '/tasks/completed/by_completion_date') return { items: [done('plain', '2026-09-03T10:00:00.000Z')] };
      if (init.query.offset) return { items: [] };
      return { items: [
        entry('plain', '2026-09-03T10:00:00.000Z', false),
        entry('habit', '2026-09-02T08:00:00.000Z', true),
        entry('habit', '2026-09-03T08:00:00.000Z', true),
        entry('habit', '2026-09-04T08:00:00.000Z', true),
      ] };
    }) as never);

    const items = await fetchCompleted(since, until, undefined, {}, { recurring: true });

    expect(items.map((item) => item.task_id)).toEqual(['plain', 'habit', 'habit', 'habit']);
    expect(items.find((item) => item.task_id === 'habit')).toMatchObject({ priority: 4, labels: ['quick'], added_at: '2025-01-01T10:00:00Z' });
  });

  it('keep going past a short page and stop on an empty one', async () => {
    sent.mockImplementation((async (path: string, init: { query: { offset?: number } }) => {
      if (path === '/tasks/completed/by_completion_date') return { items: [] };
      const offset = init.query.offset ?? 0;
      return { items: offset === 0 ? [entry('habit', '2026-09-02T08:00:00.000Z', true)] : offset === 200 ? [entry('habit', '2026-09-03T08:00:00.000Z', true)] : [] };
    }) as never);

    const items = await fetchCompleted(since, until, undefined, {}, { recurring: true });

    expect(items).toHaveLength(2);
  });

  it('do not break the history when the older endpoint is gone', async () => {
    sent.mockImplementation((async (path: string) => {
      if (path === '/tasks/completed') throw new Error('gone');
      return { items: [done('plain', '2026-09-03T10:00:00.000Z')] };
    }) as never);

    const items = await fetchCompleted(since, until, undefined, {}, { recurring: true });

    expect(items).toHaveLength(1);
  });

  it('reports an unavailable recurring history when a recap requires complete data', async () => {
    sent.mockImplementation((async (path: string) => {
      if (path === '/tasks/completed') throw new Error('gone');
      return { items: [] };
    }) as never);
    await expect(fetchCompleted(since, until, undefined, {}, { recurring: true, requireRecurring: true })).rejects.toThrow('gone');
  });

  it('fails when Todoist sends no task details at all, rather than guess what is recurring', async () => {
    sent.mockImplementation((async (path: string, init: { query: { offset?: number } }) => {
      if (path === '/tasks/completed/by_completion_date') return { items: [] };
      if (init.query.offset) return { items: [] };
      return { items: [{ ...entry('a', '2026-09-02T08:00:00.000Z', true), item_object: undefined }, { ...entry('b', '2026-09-03T08:00:00.000Z', true), item_object: undefined }] };
    }) as never);
    await expect(fetchCompleted(since, until, undefined, {}, { recurring: true, requireRecurring: true })).rejects.toThrow('missing task details');
  });

  const twoEndpoints = (plain: CompletedItem[], entries: unknown[]) => sent.mockImplementation((async (path: string, init: { query: { offset?: number; since: string; until: string } }) => {
    const inside = (at: string) => at >= init.query.since && at < init.query.until;
    if (path === '/tasks/completed/by_completion_date') return { items: plain.filter((item) => inside(item.completed_at)) };
    if (init.query.offset) return { items: [] };
    return { items: (entries as Array<{ completed_at: string }>).filter((item) => inside(item.completed_at)) };
  }) as never);
  const recap = { recurring: true, requireRecurring: true } as const;

  it('counts a completion of a deleted task once, instead of failing the whole recap', async () => {
    twoEndpoints([], [
      entry('habit', '2026-09-02T08:00:00.000Z', true),
      { ...entry('deleted', '2026-09-03T08:00:00.000Z', true), item_object: null },
    ]);
    const items = await fetchCompleted(since, until, undefined, {}, recap);
    expect(items.map((item) => item.task_id).sort()).toEqual(['deleted', 'habit']);
    expect(items.find((item) => item.task_id === 'deleted')).toMatchObject({ history_only: true, completed_by_uid: 'u', project_id: 'p' });
  });

  it('does not count a deleted task twice when the newer endpoint lists it too', async () => {
    twoEndpoints([done('deleted', '2026-09-03T08:00:00.000Z')], [{ ...entry('deleted', '2026-09-03T08:00:00.000Z', false), item_object: null }]);
    expect(await fetchCompleted(since, until, undefined, {}, recap)).toHaveLength(1);
  });

  it('counts the past occurrences of a task that is no longer recurring', async () => {
    twoEndpoints([], [
      entry('was-daily', '2026-09-02T08:00:00.000Z', false),
      entry('was-daily', '2026-09-03T08:00:00.000Z', false),
      entry('was-daily', '2026-09-04T08:00:00.000Z', false),
    ]);
    const items = await fetchCompleted(since, until, undefined, {}, recap);
    expect(items).toHaveLength(3);
    expect(items.every((item) => item.history_only)).toBe(true);
  });

  it('counts a one-off task completed, reopened and completed again once, as Todoist does', async () => {
    twoEndpoints([done('once', '2026-09-05T08:00:00.000Z')], [entry('once', '2026-09-02T08:00:00.000Z', false), entry('once', '2026-09-05T08:00:00.000Z', false)]);
    expect(await fetchCompleted(since, until, undefined, {}, recap)).toHaveLength(1);
  });

  it('counts it once too when the two completions fall in different windows of a long period', async () => {
    const yearStart = new Date(2026, 0, 1);
    const yearEnd = new Date(2027, 0, 1);
    twoEndpoints([done('once', '2026-11-05T08:00:00.000Z')], [entry('once', '2026-02-02T08:00:00.000Z', false), entry('once', '2026-11-05T08:00:00.000Z', false)]);
    expect(await fetchCompleted(yearStart, yearEnd, undefined, {}, recap)).toHaveLength(1);
  });

  it('leaves Insights as it was: only recurring occurrences are added there', async () => {
    twoEndpoints([], [entry('was-daily', '2026-09-02T08:00:00.000Z', false), { ...entry('deleted', '2026-09-03T08:00:00.000Z', true), item_object: null }]);
    expect(await fetchCompleted(since, until, undefined, {}, { recurring: true })).toHaveLength(0);
  });

  it('does not repeatedly split a window when the recurring endpoint rejects it', async () => {
    sent.mockImplementation((async (path: string) => {
      if (path === '/tasks/completed') throw new ApiError('bad request', 400);
      return { items: [] };
    }) as never);
    await expect(fetchCompleted(since, until, undefined, {}, { recurring: true, requireRecurring: true })).rejects.toThrow('bad request');
    expect(sent.mock.calls.filter(([path]) => path === '/tasks/completed')).toHaveLength(1);
  });
});

describe('the progress of a long reading (#444)', () => {
  const since = new Date(2026, 0, 1);
  const until = new Date(2026, 11, 7, 23, 59, 59, 999);

  it('counts a step per window and per endpoint, known before anything is asked', () => {
    expect(readSteps(since, until, { recurring: true })).toBe(readSteps(since, until) * 2);
    expect(readSteps(new Date(2026, 0, 1), new Date(2026, 0, 10))).toBe(1);
    expect(readSteps(since, until)).toBe(windowsOf(since, until, 89).length);
  });

  it('reports each step once, in order, and never goes past the total', async () => {
    sent.mockResolvedValue({ items: [] } as never);
    const seen: Array<[number, number]> = [];
    await fetchCompleted(since, until, undefined, {}, { recurring: true, onProgress: (done, total) => seen.push([done, total]) });

    const total = readSteps(since, until, { recurring: true });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(([, of]) => of === total)).toBe(true);
    expect(seen.map(([n]) => n)).toEqual([...seen.map(([n]) => n)].sort((a, b) => a - b));
    expect(Math.max(...seen.map(([n]) => n))).toBeLessThanOrEqual(total);
  });

  it('asks for the period and nothing else: a bounded number of requests (AGENTS.md guardrail)', async () => {
    sent.mockResolvedValue({ items: [] } as never);
    await fetchCompleted(since, until, undefined, {}, { recurring: true });
    // One request per step when every page is empty; a year is a handful of windows, not an open-ended scan.
    expect(sent.mock.calls.length).toBeLessThanOrEqual(readSteps(since, until, { recurring: true }) + 2);
    for (const [, init] of sent.mock.calls) {
      const { query } = init as { query?: Record<string, string> };
      if (query?.since) expect(new Date(query.since).getTime()).toBeGreaterThanOrEqual(since.getTime());
      if (query?.until) expect(new Date(query.until).getTime()).toBeLessThanOrEqual(until.getTime() + 1);
    }
  });
});

describe('one completion counts once (#444)', () => {
  it('takes out a repeat on a short period, whatever way the instant is written', async () => {
    sent.mockResolvedValue({ items: [done('t1', '2026-02-10T10:00:00.000000Z'), done('t1', '2026-02-10T10:00:00Z'), done('t2', '2026-02-10T10:00:00Z')] } as never);
    const items = await fetchCompleted(new Date(2026, 1, 1), new Date(2026, 1, 28));
    expect(items.map((item) => item.id).sort()).toEqual(['t1', 't2']);
  });
});
