import type { UserStatus } from './types';
import { differenceInCalendarDays } from 'date-fns';
import { intlTag, type Locale } from '@/i18n';

export interface StatusDraft {
  message: string;
  emoji: string | null;
  activeUntil: string | null;
  pauseNotifications: boolean;
  pauseActivity: boolean;
}

/** Use calendar days, not elapsed hours, so midnight and DST stay accurate. */
export function statusEndParts(date: Date, locale: Locale, now: Date): { day: 'today' | 'tomorrow' | 'date'; value: string } {
  const days = differenceInCalendarDays(date, now);
  const intl = intlTag(locale);
  const day = days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'date';
  const options: Intl.DateTimeFormatOptions = day === 'date' ? { dateStyle: 'medium', timeStyle: 'short' } : { timeStyle: 'short' };
  return { day, value: new Intl.DateTimeFormat(intl, options).format(date) };
}

/** Omit untouched fields so edits made in another client are not overwritten. */
export function statusChanges(original: StatusDraft | null, draft: StatusDraft): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (!original || original.message !== draft.message) result.message = draft.message;
  if ((!original && draft.emoji) || (original && original.emoji !== draft.emoji)) result.emoji = draft.emoji;
  if ((!original && draft.activeUntil) || (original && original.activeUntil !== draft.activeUntil)) result.active_until = draft.activeUntil;
  const effects: Record<string, object | null> = {};
  if ((!original && draft.pauseNotifications) || (original && original.pauseNotifications !== draft.pauseNotifications)) {
    effects.pause_notifications = draft.pauseNotifications ? {} : null;
  }
  if ((!original && draft.pauseActivity) || (original && original.pauseActivity !== draft.pauseActivity)) {
    effects.pause_activity = draft.pauseActivity ? {} : null;
  }
  if (Object.keys(effects).length) result.effects = effects;
  return result;
}

export function activeStatus(status: UserStatus | null | undefined, now = Date.now()): UserStatus | null {
  if (!status) return null;
  if (status.active_until && Date.parse(status.active_until) <= now) return null;
  return status;
}

/** Apply the same partial merge as Todoist, retaining fields we do not know. */
export function mergeStatus(status: UserStatus | null | undefined, patch: Record<string, unknown> | null): UserStatus | null {
  if (patch === null) return null;
  status = activeStatus(status);
  const next = { ...status, ...patch } as UserStatus;
  if (patch.effects && typeof patch.effects === 'object') {
    next.effects = { ...status?.effects, ...patch.effects };
  }
  return next;
}

/** Whether the current snapshot still reflects the fields the user submitted. */
export function statusReflects(status: UserStatus | null | undefined, patch: Record<string, unknown> | null): boolean {
  if (patch === null) return !status;
  if (!status) return false;
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'effects' && value && typeof value === 'object') {
      for (const [effect, expected] of Object.entries(value)) {
        if (Boolean(status.effects?.[effect]) !== Boolean(expected)) return false;
      }
    } else if (key === 'active_until' && typeof value === 'string' && typeof status.active_until === 'string') {
      if (Date.parse(value) !== Date.parse(status.active_until)) return false;
    } else {
      const actual = (status as Record<string, unknown>)[key];
      if (value === null ? actual != null : actual !== value) return false;
    }
  }
  return true;
}
