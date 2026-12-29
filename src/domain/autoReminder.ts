import { command, type Command } from '@/api/commands';
import { readTime } from '@/domain/nlp';
import type { Snapshot, TodoistDue, TodoistUser } from '@/domain/types';

/**
 * The automatic reminder Todoist's own apps add to a task that has a time (#439).
 *
 * Todoist keeps the account's choice as `user.auto_reminder`, in minutes
 * before the task, and its apps turn it into an ordinary relative reminder
 * (`reminder_add`) when a task gets a date with a time. The API does nothing
 * of the kind by itself: a task written through `item_add` alone has no
 * reminder, so no notification.
 *
 * Only a whole, non-negative number is read as a choice. 0 is "at the time of
 * the task", not "off". How the account says "no automatic reminder" is not
 * documented; anything that is not such a number (absent, null, negative)
 * adds nothing, so a person who turned it off never gets one.
 *
 * Reminders belong to the paid plans: a free account would only have each of
 * them refused, so it is not asked.
 */
export function autoReminderOffset(user: TodoistUser | null): number | null {
  if (!user) return null;
  const paid = user.is_premium === true || (Boolean(user.premium_status) && user.premium_status !== 'not_premium');
  if (!paid) return null;
  const minutes = user.auto_reminder;
  return typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= 0 ? minutes : null;
}

/** A date with a time of day, or a repeat rule that names one ("every day at 15h"). */
export function dueHasTime(due: Pick<TodoistDue, 'date' | 'string' | 'is_recurring'> | null | undefined): boolean {
  if (!due) return false;
  if (due.date) return due.date.includes('T');
  return Boolean(due.is_recurring && due.string && readTime(due.string));
}

const dueOf = (args: Record<string, unknown>): TodoistDue | null | undefined =>
  'due' in args ? (args.due as TodoistDue | null | undefined) : undefined;

/**
 * Adds, to a batch of commands, the reminder Todoist's apps would have added.
 *
 * - A new task with a time gets one, in the same request, pointing at the
 *   task's temp id.
 * - An existing task gets one only when this change gives it its first time,
 *   and only if it has no reminder at all: moving a timed task never adds
 *   one, and a reminder deleted on purpose is not put back.
 * - A batch that already carries a reminder for the task is left as it is.
 */
export function withAutoReminders(snapshot: Snapshot, commands: Command[]): Command[] {
  const minutes = autoReminderOffset(snapshot.user);
  if (minutes === null) return commands;

  const covered = new Set<string>();
  for (const cmd of commands) {
    if (cmd.type === 'reminder_add' && typeof cmd.args.item_id === 'string') covered.add(cmd.args.item_id);
  }
  const reminded = new Set<string>();
  for (const reminder of Object.values(snapshot.reminders ?? {})) {
    if (!reminder.is_deleted) reminded.add(reminder.item_id);
  }

  const added: Command[] = [];
  const add = (itemId: string) => {
    if (covered.has(itemId) || reminded.has(itemId)) return;
    covered.add(itemId);
    added.push({ ...command('reminder_add', { item_id: itemId, type: 'relative', minute_offset: minutes }), automaticReminder: true });
  };

  for (const cmd of commands) {
    const due = dueOf(cmd.args);
    if (!dueHasTime(due)) continue;
    if (cmd.type === 'item_add' && cmd.temp_id) add(cmd.temp_id);
    if (cmd.type === 'item_update' && typeof cmd.args.id === 'string') {
      const item = snapshot.items[cmd.args.id];
      if (item && !dueHasTime(item.due)) add(item.id);
    }
  }
  return added.length > 0 ? [...commands, ...added] : commands;
}

/** A reminder refused (a plan that lost the feature, say) is not a reason to tell the person their task failed. */
export function withoutReminderFailures<F extends { uuid: string }>(failures: F[], commands: Command[]): F[] {
  const reminders = new Set(commands.filter((cmd) => cmd.type === 'reminder_add' && cmd.automaticReminder).map((cmd) => cmd.uuid));
  return failures.filter((failure) => !reminders.has(failure.uuid));
}
