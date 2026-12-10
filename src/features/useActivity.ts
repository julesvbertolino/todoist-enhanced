import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchActivityPage, isPlanRefusal, MAX_PAGES, PAGE_SIZE } from '@/api/activity';
import { mergePages, type ActivityEvent, type ActivityQuery } from '@/domain/activity';
import { demoActivity } from '@/demo/demoActivity';
import { useStore } from '@/store/store';

/** A skeleton that flashes is worse than none: it stays at least this long. */
const MIN_SKELETON_MS = 450;

export type ActivityStatus = 'loading' | 'ready' | 'more' | 'error' | 'limit';
/** Prototype switch: forces a state so each one can be looked at without waiting for it. */
export type ForcedState = 'live' | 'loading' | 'empty' | 'limit' | 'error';

/**
 * Reads one activity log, one page at a time.
 *
 * The network guardrail, in order: nothing is read unless `enabled` (the log
 * is open), a new query aborts the previous read, a second page is read only
 * when `more()` is called by a click and never twice at once, and no log walks
 * past MAX_PAGES pages. Identical reads are shared by `fetchActivityPage`.
 */
export function useActivity(query: ActivityQuery, enabled: boolean, forced: ForcedState = 'live') {
  const demo = useStore((s) => s.demo);
  const connected = useStore((s) => s.connected);
  const snapshot = useStore((s) => s.snapshot);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [status, setStatus] = useState<ActivityStatus>('loading');
  const [next, setNext] = useState<string | null>(null);
  const [pages, setPages] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const key = JSON.stringify(query);

  useEffect(() => {
    if (!enabled) return;
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    busy.current = true;
    setStatus('loading'); setEvents([]); setNext(null); setPages(0);

    if (forced === 'loading') return () => mine.abort();
    if (forced === 'error') { busy.current = false; setStatus('error'); return () => mine.abort(); }
    if (forced === 'limit') { busy.current = false; setStatus('limit'); return () => mine.abort(); }
    if (forced === 'empty') { busy.current = false; setStatus('ready'); return () => mine.abort(); }

    if (demo) {
      const timer = window.setTimeout(() => {
        busy.current = false;
        const all = demoActivity(snapshotRef.current, JSON.parse(key) as ActivityQuery);
        setEvents(all.slice(0, PAGE_SIZE)); setNext(all.length > PAGE_SIZE ? String(PAGE_SIZE) : null); setPages(1); setStatus('ready');
      }, 700);
      return () => { window.clearTimeout(timer); mine.abort(); };
    }
    if (!connected) { busy.current = false; return () => mine.abort(); }

    const started = Date.now();
    const later = (apply: () => void) => {
      const wait = Math.max(0, MIN_SKELETON_MS - (Date.now() - started));
      timer = window.setTimeout(() => { if (!mine.signal.aborted) apply(); }, wait);
    };
    let timer = 0;
    fetchActivityPage(JSON.parse(key) as ActivityQuery, null, mine.signal).then((page) => later(() => {
      busy.current = false; setEvents(page.events); setNext(page.next); setPages(1); setStatus('ready');
    })).catch((error: unknown) => {
      if (mine.signal.aborted) return;
      later(() => { busy.current = false; setStatus(isPlanRefusal(error) ? 'limit' : 'error'); });
    });
    return () => { window.clearTimeout(timer); mine.abort(); };
  }, [enabled, key, forced, demo, connected, attempt]);

  const more = useCallback(() => {
    if (busy.current || !next || pages >= MAX_PAGES || forced !== 'live') return;
    const mine = controller.current;
    if (!mine || mine.signal.aborted) return;
    busy.current = true; setStatus('more');
    if (demo) {
      const all = demoActivity(snapshotRef.current, JSON.parse(key) as ActivityQuery);
      const from = Number(next);
      window.setTimeout(() => {
        if (mine.signal.aborted) return;
        busy.current = false;
        setEvents((shown) => mergePages(shown, all.slice(from, from + PAGE_SIZE)));
        setNext(from + PAGE_SIZE < all.length ? String(from + PAGE_SIZE) : null); setPages((n) => n + 1); setStatus('ready');
      }, 350);
      return;
    }
    fetchActivityPage(JSON.parse(key) as ActivityQuery, next, mine.signal).then((page) => {
      if (mine.signal.aborted) return;
      busy.current = false; setEvents((shown) => mergePages(shown, page.events)); setNext(page.next); setPages((n) => n + 1); setStatus('ready');
    }).catch(() => { if (!mine.signal.aborted) { busy.current = false; setStatus('error'); } });
  }, [next, pages, forced, demo, key]);

  return {
    events, status, hasMore: Boolean(next), capped: Boolean(next) && pages >= MAX_PAGES,
    more, retry: () => setAttempt((n) => n + 1),
  };
}
