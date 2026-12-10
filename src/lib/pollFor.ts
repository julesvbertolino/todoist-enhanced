/**
 * Looks for something React has yet to draw, every `delay` ms, at most
 * `tries` times, then calls `found` with it. Returns a cancel for an effect's
 * cleanup. Bounded, so something that never appears costs a second, not a
 * timer that runs for as long as the page is open (#615).
 */
export function pollFor<T>(find: () => T | null | undefined, found: (value: T) => void, tries = 30, delay = 30): () => void {
  let timer: number | undefined;
  let left = tries;
  const look = () => {
    const value = find();
    if (value) found(value);
    else if (--left > 0) timer = window.setTimeout(look, delay);
  };
  timer = window.setTimeout(look, 0);
  return () => window.clearTimeout(timer);
}
