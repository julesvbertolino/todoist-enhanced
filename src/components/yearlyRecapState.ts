import { useCallback, useSyncExternalStore } from 'react';
import { useStore } from '@/store/store';
import { lastQuarter, periodKey, quarterToAnnounce, recapAnnouncementYear, type RecapPeriod } from '@/domain/wrapped';

/** A local preview recaps the year in progress and keeps every preference on this device. */
export const recapPreview = (): boolean => import.meta.env.DEV && import.meta.env.VITE_RECAP_PREVIEW === '1';
/** The year the recap is about: the one just ended, or the current one in a preview. */
export const recapYear = (now = new Date()): number => recapPreview() ? now.getFullYear() : recapAnnouncementYear(now) ?? now.getFullYear() - 1;

/* "Later" and, in a preview, "seen" last for this visit only; they are never written to the account. */
const local = { later: '', seen: '' };
const listeners = new Set<() => void>();
const change = (patch: Partial<typeof local>) => { Object.assign(local, patch); listeners.forEach((fn) => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };

/* Whether the app is calm enough to announce the recap (no tour, no window, setup done). Set by the app shell. */
let announceNow = false;
export const setRecapAnnounce = (value: boolean) => { if (announceNow === value) return; announceNow = value; change({}); };
export const useRecapAnnounce = (): boolean => useSyncExternalStore(subscribe, () => announceNow);

/* "Later" brings the announcement back after a week, on this device (never in a preview, which forgets it with the
   visit). Kept per period, so putting one recap off does not hide the next. */
const LATER_MS = 7 * 24 * 60 * 60 * 1000;
const laterKey = (period: RecapPeriod) => `enhanced:yearly-recap-later:${periodKey(period)}`;
export const laterUntil = (period: RecapPeriod): number => { try { return Number(localStorage.getItem(laterKey(period))) || 0; } catch { return 0; } };
export const postponeRecap = (period: RecapPeriod) => {
  if (!recapPreview()) { try { localStorage.setItem(laterKey(period), String(Date.now() + LATER_MS)); } catch { /* the choice then lasts this visit */ } }
  change({ later: periodKey(period) });
};
export const useRecapPostponed = (period: RecapPeriod | null): boolean => useSyncExternalStore(subscribe,
  () => !!period && (local.later === periodKey(period) || (!recapPreview() && laterUntil(period) > Date.now())));
const useLocalSeen = (): string => useSyncExternalStore(subscribe, () => local.seen);

/** The year's recap, unless a quarter is asked for. */
export const openRecap = (period: RecapPeriod = { year: recapYear(), quarter: null }) =>
  window.dispatchEvent(new CustomEvent<RecapPeriod>('enhanced:yearly-recap', { detail: period }));

/** The period the dashboard and the settings offer for quarters: the last one that is over. */
export const recapQuarter = (now = new Date()): RecapPeriod => quarterToAnnounce(now) ?? lastQuarter(now);

/** Whether the person has been through an announcement, and the way to say they have. */
export function useRecapSeen(): { seen: (period: RecapPeriod) => boolean; markSeen: (period: RecapPeriod) => void } {
  const seenYear = useStore((s) => s.prefs.seenYearlyRecap);
  const seenQuarter = useStore((s) => s.prefs.seenQuarterlyRecap);
  const setPrefs = useStore((s) => s.setPrefs);
  const localSeen = useLocalSeen();
  const markSeen = useCallback((period: RecapPeriod) => {
    if (recapPreview()) change({ seen: periodKey(period) });
    else if (period.quarter === null) setPrefs({ seenYearlyRecap: period.year });
    else setPrefs({ seenQuarterlyRecap: periodKey(period) });
  }, [setPrefs]);
  const seen = useCallback((period: RecapPeriod) => recapPreview() ? localSeen === periodKey(period)
    : period.quarter === null ? seenYear !== null && seenYear >= period.year
      : seenQuarter !== null && seenQuarter >= periodKey(period), [localSeen, seenYear, seenQuarter]);
  return { seen, markSeen };
}
