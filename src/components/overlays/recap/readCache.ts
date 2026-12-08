/**
 * The recap reads a year of history, which is slow and costs requests. Closing
 * the recap and opening it again a moment later keeps what was read, for a
 * few minutes, so the second opening is instant and sends nothing. The key
 * names the account, the year and whether the year is still in progress; a
 * retry after an error asks for a fresh reading.
 */
export const RECAP_CACHE_MS = 10 * 60 * 1000;

let kept: { key: string; at: number; value: unknown } | null = null;

export function cachedRecap<T>(key: string, now = Date.now()): T | null {
  if (!kept || kept.key !== key || now - kept.at > RECAP_CACHE_MS) return null;
  return kept.value as T;
}

export function keepRecap<T>(key: string, value: T, now = Date.now()): void {
  kept = { key, at: now, value };
}

export function forgetRecap(): void {
  kept = null;
}
