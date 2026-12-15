import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pollFor } from './pollFor';

describe('pollFor (#615)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('stops looking after its tries when the thing never appears', () => {
    const find = vi.fn(() => null);
    const found = vi.fn();
    pollFor(find, found, 30, 30);
    vi.advanceTimersByTime(60_000);
    expect(find).toHaveBeenCalledTimes(30);
    expect(found).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('hands over what it finds once it is drawn, and stops', () => {
    let drawn: string | null = null;
    const find = vi.fn(() => drawn);
    const found = vi.fn();
    pollFor(find, found);
    vi.advanceTimersByTime(100);
    drawn = 'section';
    vi.advanceTimersByTime(1_000);
    expect(found).toHaveBeenCalledExactlyOnceWith('section');
    expect(vi.getTimerCount()).toBe(0);
  });
  it('leaves no timer once cancelled', () => {
    const find = vi.fn(() => null);
    const cancel = pollFor(find, vi.fn());
    vi.advanceTimersByTime(100);
    cancel();
    const calls = find.mock.calls.length;
    vi.advanceTimersByTime(10_000);
    expect(find).toHaveBeenCalledTimes(calls);
    expect(vi.getTimerCount()).toBe(0);
  });
});
