import { describe, expect, it } from 'vitest';
import { updateItem, deleteItem } from '@/api/commands';
import { command } from '@/api/commands';
import { emptySnapshot } from '@/domain/types';
import { item } from '@/test/items';
import { overlayQueuedIntent } from './queuedIntent';

describe('pending intent', () => {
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
