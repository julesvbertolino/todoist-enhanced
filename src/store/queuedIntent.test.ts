import { describe, expect, it } from 'vitest';
import { updateItem, deleteItem } from '@/api/commands';
import { command } from '@/api/commands';
import { emptySnapshot } from '@/domain/types';
import { item } from '@/test/items';
import { overlayQueuedIntent } from './queuedIntent';
import { revertRefused } from './helpers';
import type { TodoistUser } from '@/domain/types';

describe('pending intent', () => {
  it('replays a status patch without overwriting fields read from another client, and rolls it back on refusal', () => {
    const server = emptySnapshot();
    server.user = { id: 'me', email: '', full_name: '', inbox_project_id: '', start_day: 1, tz_info: { timezone: 'UTC', hours: 0, minutes: 0, is_dst: 0 }, status: { message: 'Old', emoji: '🌴', effects: { pause_notifications: { scope: 'all' }, other: { keep: true } } } } satisfies TodoistUser;
    const local = { ...server, user: { ...server.user, status: { ...server.user.status, message: 'Away' } } };
    const update = command('user_update', { status: { message: 'Away', effects: { pause_notifications: null } } });
    const replay = overlayQueuedIntent(server, local, [update], {});
    expect(replay.user?.status).toEqual({ message: 'Away', emoji: '🌴', effects: { pause_notifications: null, other: { keep: true } } });
    expect(revertRefused(replay, server, [update], [{ uuid: update.uuid }]).user?.status).toEqual(server.user.status);
    const another = { ...server, user: { ...server.user, id: 'another' } };
    expect(overlayQueuedIntent(another, local, [update], {}).user?.status).toEqual(another.user.status);
  });
  it('keeps a queued edit visible after an older server response', () => {
    const server = emptySnapshot();
    server.items.a = item({ id: 'a', content: 'old' });
    const local = { ...server, items: { a: item({ id: 'a', content: 'new' }) } };
    expect(overlayQueuedIntent(server, local, [updateItem('a', { content: 'new' })], {}).items.a.content).toBe('new');
  });
  it('keeps a pending deletion hidden after an older server response', () => {
    const server = emptySnapshot();
    server.items.a = item({ id: 'a' });
    expect(overlayQueuedIntent(server, { ...server, items: {} }, [deleteItem('a')], {}).items.a).toBeUndefined();
  });
  it('preserves queued reminders and resolves both temporary identifiers', () => {
    const server = emptySnapshot();
    const local = emptySnapshot();
    local.reminders.tempReminder = { id: 'tempReminder', item_id: 'tempTask', type: 'relative', due: null, minute_offset: 30, is_deleted: false };
    const pending = command('reminder_add', { item_id: 'tempTask', type: 'relative', minute_offset: 30 }, 'tempReminder');
    const result = overlayQueuedIntent(server, local, [pending], { tempTask: 'task', tempReminder: 'reminder' });
    expect(result.reminders.reminder).toMatchObject({ id: 'reminder', item_id: 'task', minute_offset: 30 });
    expect(result.reminders.tempReminder).toBeUndefined();
  });
  it('keeps a queued reminder deletion hidden after an older server response', () => {
    const server = emptySnapshot();
    server.reminders.r = { id: 'r', item_id: 'a', type: 'relative', due: null, minute_offset: 30, is_deleted: false };
    expect(overlayQueuedIntent(server, { ...server, reminders: {} }, [command('reminder_delete', { id: 'r' })], {}).reminders.r).toBeUndefined();
  });
});
