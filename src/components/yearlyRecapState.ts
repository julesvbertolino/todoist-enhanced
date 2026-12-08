import { useCallback, useSyncExternalStore } from 'react';
import { useStore } from '@/store/store';
import { recapAnnouncementYear } from '@/domain/wrapped';

/** A local preview recaps the year in progress and keeps every preference on this device. */
export const recapPreview = (): boolean => import.meta.env.DEV && import.meta.env.VITE_RECAP_PREVIEW === '1';
/** The year the recap is about: the one just ended, or the current one in a preview. */
export const recapYear = (now = new Date()): number => recapPreview() ? now.getFullYear() : recapAnnouncementYear(now) ?? now.getFullYear() - 1;

/* "Later" and, in a preview, "seen" last for this visit only; they are never written to the account. */
const local = { later: false, seen: false };
const listeners = new Set<() => void>();
const change = (patch: Partial<typeof local>) => { Object.assign(local, patch); listeners.forEach((fn) => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };

/* Whether the app is calm enough to announce the recap (no tour, no window, setup done). Set by the app shell. */
let announceNow = false;
export const setRecapAnnounce = (value: boolean) => { if (announceNow === value) return; announceNow = value; change({}); };
export const useRecapAnnounce = (): boolean => useSyncExternalStore(subscribe, () => announceNow);

/* "Later" brings the announcement back after a week, on this device (never in a preview, which forgets it with the visit). */
const LATER_KEY = 'enhanced:yearly-recap-later';
const LATER_MS = 7 * 24 * 60 * 60 * 1000;
export const laterUntil = (): number => { try { return Number(localStorage.getItem(LATER_KEY)) || 0; } catch { return 0; } };
export const postponeRecap = () => {
  if (!recapPreview()) { try { localStorage.setItem(LATER_KEY, String(Date.now() + LATER_MS)); } catch { /* the choice then lasts this visit */ } }
  change({ later: true });
};
export const useRecapPostponed = (): boolean => useSyncExternalStore(subscribe, () => local.later || (!recapPreview() && laterUntil() > Date.now()));
const useLocalSeen = (): boolean => useSyncExternalStore(subscribe, () => local.seen);

export const openRecap = () => window.dispatchEvent(new Event('enhanced:yearly-recap'));

/** Whether the person has been through the announcement, and the way to say they have. */
export function useRecapSeen(): { seen: boolean; markSeen: () => void } {
  const seenYear = useStore((s) => s.prefs.seenYearlyRecap);
  const setPrefs = useStore((s) => s.setPrefs);
  const localSeen = useLocalSeen();
  const year = recapYear();
  const markSeen = useCallback(() => { if (recapPreview()) change({ seen: true }); else setPrefs({ seenYearlyRecap: year }); }, [setPrefs, year]);
  return { seen: recapPreview() ? localSeen : seenYear !== null && seenYear >= year, markSeen };
}
