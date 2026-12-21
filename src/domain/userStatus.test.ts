import { describe, expect, it } from 'vitest';
import { activeStatus, mergeStatus, statusChanges, statusEndParts, statusReflects, type StatusDraft } from './userStatus';

const original: StatusDraft = { message: 'Focus', emoji: '🎯', activeUntil: '2030-01-01T10:00:00Z', pauseNotifications: true, pauseActivity: false };

describe('status updates', () => {
  it('uses local calendar days for the end and preserves the time', () => {
    const now = new Date(2026, 11, 21, 23, 50);
    expect(statusEndParts(new Date(2026, 11, 22, 0, 5), 'en', now)).toEqual({ day: 'tomorrow', value: '00:05' });
    expect(statusEndParts(new Date(2026, 11, 22, 17), 'fr', new Date(2026, 11, 22, 8))).toEqual({ day: 'today', value: '17:00' });
    expect(statusEndParts(new Date(2027, 0, 5, 17), 'en', now).day).toBe('date');
  });
  it('sends only changed fields, preserving other effects and server changes', () => {
    expect(statusChanges(original, { ...original, message: 'Away', pauseNotifications: false })).toEqual({
      message: 'Away', effects: { pause_notifications: null },
    });
  });
  it('sends explicit null when clearing an optional field', () => {
    expect(statusChanges(original, { ...original, emoji: null, activeUntil: null })).toEqual({ emoji: null, active_until: null });
  });
  it('omits disabled effects for a new status', () => {
    expect(statusChanges(null, { ...original, pauseNotifications: false, activeUntil: null })).toEqual({ message: 'Focus', emoji: '🎯' });
  });
  it('hides an expired status without discarding malformed or missing dates', () => {
    expect(activeStatus({ message: 'Away', active_until: '2020-01-01T00:00:00Z' }, Date.parse('2021-01-01'))).toBeNull();
    expect(activeStatus({ message: 'Focus', active_until: 'unknown' })).toEqual({ message: 'Focus', active_until: 'unknown' });
  });
  it('does not carry an expired status into a new one', () => {
    expect(mergeStatus({ message: 'Old', active_until: '2020-01-01T00:00:00Z', effects: { pause_notifications: {} } }, { message: 'New' })).toEqual({ message: 'New' });
  });
  it('recognises optional fields removed by the server, but rejects a rolled-back change', () => {
    expect(statusReflects({ message: 'New' }, { message: 'New', emoji: null, effects: { pause_notifications: null } })).toBe(true);
    expect(statusReflects({ message: 'Old' }, { message: 'New' })).toBe(false);
  });
});
