import { describe, expect, it } from 'vitest';
import { RECAP_CACHE_MS, cachedRecap, forgetRecap, keepRecap } from './readCache';

describe('recap reading cache', () => {
  it('serves a second opening without a new reading, for the same account and year', () => {
    forgetRecap();
    keepRecap('42:2026:running', { n: 1 }, 1000);
    expect(cachedRecap('42:2026:running', 1000 + 60_000)).toEqual({ n: 1 });
  });
  it('never serves another account, another year or a year no longer in progress', () => {
    forgetRecap();
    keepRecap('42:2026:running', { n: 1 }, 0);
    expect(cachedRecap('43:2026:running', 10)).toBeNull();
    expect(cachedRecap('42:2025:whole', 10)).toBeNull();
    expect(cachedRecap('42:2026:whole', 10)).toBeNull();
  });
  it('expires, and forgets on request (a retry)', () => {
    forgetRecap();
    keepRecap('a', 1, 0);
    expect(cachedRecap('a', RECAP_CACHE_MS + 1)).toBeNull();
    keepRecap('a', 1, 0);
    forgetRecap();
    expect(cachedRecap('a', 1)).toBeNull();
  });
});
