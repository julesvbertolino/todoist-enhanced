import { addDays, endOfMonth, endOfWeek, startOfDay, startOfMonth, startOfWeek } from 'date-fns';
import { dueDate, toApiDate, weekStartsOnOf } from './dates';
import type { CreatedFilter, DateFilter, Item, ViewFilters } from './types';

/** Calendar dates are compared as local days, never as UTC midnights. */
export function matchesDateFilter(value: string | null | undefined, filter: DateFilter = 'all', now = new Date(), startDay?: number): boolean {
  if (filter === 'all') return true;
  if (filter === 'none') return !value;
  if (!value) return false;
  const date = value.slice(0, 10), today = toApiDate(now);
  if (filter === 'overdue') return date < today;
  if (filter === 'today') return date === today;
  if (filter === 'week') return date >= toApiDate(startOfWeek(now, { weekStartsOn: weekStartsOnOf(startDay) })) && date <= toApiDate(endOfWeek(now, { weekStartsOn: weekStartsOnOf(startDay) }));
  if (filter === 'month') return date >= toApiDate(startOfMonth(now)) && date <= toApiDate(endOfMonth(now));
  return date >= today && date <= toApiDate(addDays(startOfDay(now), filter === 'next7' ? 6 : 29));
}

export function matchesCreatedFilter(value: string | null | undefined, filter: CreatedFilter = 'all', now = new Date()): boolean {
  if (filter === 'all') return true;
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const day = toApiDate(date), today = toApiDate(now);
  const days = filter === 'today' ? 0 : filter === 'last7' ? 6 : 29;
  return day >= toApiDate(addDays(startOfDay(now), -days)) && day <= today;
}

export function matchesTaskDates(item: Item, filters: ViewFilters, startDay?: number, now = new Date()): boolean {
  if ((!filters.date || filters.date === 'all') && (!filters.deadline || filters.deadline === 'all') && (!filters.created || filters.created === 'all')) return true;
  const due = filters.date && filters.date !== 'all' ? dueDate(item) : null;
  const localDue = due && !Number.isNaN(due.getTime()) ? toApiDate(due) : null;
  return matchesDateFilter(localDue, filters.date, now, startDay)
    && matchesDateFilter(item.deadline?.date, filters.deadline, now, startDay)
    && matchesCreatedFilter(item.added_at, filters.created, now);
}
