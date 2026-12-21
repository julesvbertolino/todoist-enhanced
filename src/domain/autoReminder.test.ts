import { describe, expect, it } from 'vitest';
import { addItem, command, updateItem } from '@/api/commands';
import { emptySnapshot, type Reminder, type Snapshot, type TodoistUser } from './types';
import { item } from '@/test/items';
import { autoReminderOffset, dueHasTime, withAutoReminders, withoutReminderFailures } from './autoReminder';

const user = (extra: Partial<TodoistUser> = {}): TodoistUser => ({
  id: 'me', email: '', full_name: '', inbox_project_id: 'inbox',
  tz_info: { timezone: 'Europe/Paris', hours: 1, minutes: 0, is_dst: 0 }, start_day: 1,
  is_premium: true, premium_status: 'current_personal_plan', auto_reminder: 0, ...extra,
});
const timed = { date: '2026-12-17T09:00:00', timezone: null, string: 'tomorrow 9am', lang: 'en', is_recurring: false };
const dated = { date: '2026-12-17', timezone: null, string: 'tomorrow', lang: 'en', is_recurring: false };
const snapshotWith = (extra: Partial<Snapshot> = {}, u: TodoistUser | null = user()): Snapshot => ({ ...emptySnapshot(), user: u, ...extra });
const reminder = (over: Partial<Reminder> = {}): Reminder => ({ id: 'r', item_id: 'a', type: 'relative', due: null, minute_offset: 10, is_deleted: false, ...over });
const typesOf = (commands: Array<{ type: string }>) => commands.map((c) => c.type);

describe('automatic reminder (#439)', () => {
  it('reads the account setting: 0 is "at the time", anything unreadable is nothing', () => {
    expect(autoReminderOffset(user({ auto_reminder: 0 }))).toBe(0);
    expect(autoReminderOffset(user({ auto_reminder: 30 }))).toBe(30);
    for (const bad of [null, undefined, -1, 1.5]) expect(autoReminderOffset(user({ auto_reminder: bad as number | null }))).toBeNull();
    expect(autoReminderOffset(null)).toBeNull();
  });

  it('asks nothing of a free account', () => {
    expect(autoReminderOffset(user({ is_premium: false, premium_status: 'not_premium' }))).toBeNull();
  });

  it('sees a time in a date, and in a repeat rule that has no date yet', () => {
    expect(dueHasTime(timed)).toBe(true);
    expect(dueHasTime(dated)).toBe(false);
    expect(dueHasTime({ date: '', string: 'every day at 15h', is_recurring: true })).toBe(true);
    expect(dueHasTime({ date: '', string: 'every monday', is_recurring: true })).toBe(false);
    expect(dueHasTime(null)).toBe(false);
  });

  it('adds a relative reminder to a new task with a time, in the same batch', () => {
    const add = addItem({ content: 'x', due: timed }, 'temp-1');
    const out = withAutoReminders(snapshotWith({}, user({ auto_reminder: 15 })), [add]);
    expect(typesOf(out)).toEqual(['item_add', 'reminder_add']);
    expect(out[1].args).toEqual({ item_id: 'temp-1', type: 'relative', minute_offset: 15 });
  });

  it('adds nothing for a date without a time, a free account, or an unset preference', () => {
    const noTime = [addItem({ content: 'x', due: dated }, 't')];
    expect(withAutoReminders(snapshotWith(), noTime)).toBe(noTime);
    const add = [addItem({ content: 'x', due: timed }, 't')];
    expect(withAutoReminders(snapshotWith({}, user({ is_premium: false, premium_status: 'not_premium' })), add)).toBe(add);
    expect(withAutoReminders(snapshotWith({}, user({ auto_reminder: null })), add)).toBe(add);
  });

  it('adds one when a time is given to a task that had none, and only if it has no reminder', () => {
    const items = { a: item({ id: 'a', due: dated }) };
    const out = withAutoReminders(snapshotWith({ items }), [updateItem('a', { due: timed })]);
    expect(typesOf(out)).toEqual(['item_update', 'reminder_add']);
    expect(out[1].args.item_id).toBe('a');

    const has = snapshotWith({ items, reminders: { r: reminder() } });
    expect(typesOf(withAutoReminders(has, [updateItem('a', { due: timed })]))).toEqual(['item_update']);
    const deleted = snapshotWith({ items, reminders: { r: reminder({ is_deleted: true }) } });
    expect(typesOf(withAutoReminders(deleted, [updateItem('a', { due: timed })]))).toEqual(['item_update', 'reminder_add']);
  });

  it('does not add one when a task that already had a time is moved, or a date is removed', () => {
    const items = { a: item({ id: 'a', due: timed }), b: item({ id: 'b', due: dated }) };
    const snap = snapshotWith({ items });
    const batch = [updateItem('a', { due: { ...timed, date: '2026-12-18T10:00:00' } }), updateItem('b', { due: null }), updateItem('b', { content: 'y' })];
    expect(withAutoReminders(snap, batch)).toBe(batch);
  });

  it('does not double a reminder the batch already carries, nor one per repeated update', () => {
    const items = { a: item({ id: 'a', due: dated }) };
    const snap = snapshotWith({ items });
    const twice = withAutoReminders(snap, [updateItem('a', { due: timed }), updateItem('a', { due: timed })]);
    expect(typesOf(twice).filter((t) => t === 'reminder_add')).toHaveLength(1);
  });

  it('keeps a refused reminder out of the failures the person is told about', () => {
    const [add, reminderCmd] = withAutoReminders(snapshotWith(), [addItem({ content: 'x', due: timed }, 't')]);
    const failures = [{ uuid: add.uuid }, { uuid: reminderCmd.uuid }];
    expect(withoutReminderFailures(failures, [add, reminderCmd])).toEqual([{ uuid: add.uuid }]);
  });
  it('reports a refused reminder explicitly requested by the person', () => {
    const manual = command('reminder_add', { item_id: 'a', type: 'relative', minute_offset: 30 });
    const failures = [{ uuid: manual.uuid }];
    expect(withoutReminderFailures(failures, [manual])).toEqual(failures);
  });
});
