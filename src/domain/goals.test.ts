import { describe, expect, it } from 'vitest';
import { emptySnapshot, type Item, type Note, type Snapshot } from './types';
import { achievedContent, counts, goalContent, goalOf, progressOf, readGoals, settleTasks, withGoal, withLink, withTask, type Goal, GOAL_BUDGET } from './goals';

const goal = (id: string, sources: string[], extra: Partial<Goal> = {}): Goal => ({ id, name: id, date: '', state: 'active', sources, created: 1, at: 1, ...extra });
const task = (id: string, extra: Partial<Item> = {}) => ({ id, project_id: 'p', section_id: null, parent_id: null, content: id, labels: [], due: null, checked: false, is_deleted: false, ...extra }) as Item;
const note = (id: string, content: string) => ({ id, content, project_id: 'inbox', item_id: null, is_deleted: false }) as unknown as Note;
const snap = (extra: Partial<Snapshot> = {}): Snapshot => ({ ...emptySnapshot(), user: { id: 'u', inbox_project_id: 'inbox', start_day: 1 } as Snapshot['user'], ...extra });
const by = <T extends { id: string }>(...all: T[]) => Object.fromEntries(all.map((one) => [one.id, one]));
const now = new Date(2026, 11, 30, 12);

describe('goal comments', () => {
  it('reads back what it wrote, and leaves a newer version alone', () => {
    const one = goal('a', ['p:1', 's:2', 't:3']);
    const book = readGoals(snap({ notes: by(note('n', goalContent(one)), note('later', goalContent(one).replace('"v":1', '"v":2').replace('"id":"a"', '"id":"b"'))) }));
    expect(book.goals).toEqual([one]);
    expect(book.noteOf).toEqual({ a: 'n' });
    expect(book.stale).toEqual([]);
    expect(readGoals(snap({ notes: by(note('n', achievedContent([]).replace('"v":1', '"v":2'))) })).locked).toBe(true);
  });
  it('keeps the later copy while a goal moves between comments, whichever way', () => {
    const open = goal('a', ['p:1'], { at: 5 });
    const done = goal('a', ['p:1'], { at: 6, state: 'achieved', achieved: '2026-12-30', done: 4, total: 4 });
    const moved = readGoals(snap({ notes: by(note('n', goalContent(open)), note('z', achievedContent([done]))) }));
    expect(moved.goals).toEqual([done]);
    expect(moved.stale).toEqual(['n']);
    const back = readGoals(snap({ notes: by(note('n', goalContent({ ...open, at: 7 })), note('z', achievedContent([done]))) }));
    expect(back.goals[0].state).toBe('active');
    expect(back.stale).toEqual([]);
  });
  it('holds 600 tasks picked one by one, and 30 achieved goals', () => {
    const id = (n: number) => `6fFPHV272WWh${String(n).padStart(4, '0')}`;
    expect(goalContent(goal(crypto.randomUUID(), Array.from({ length: 600 }, (_, n) => `t:${id(n)}`))).length).toBeLessThan(GOAL_BUDGET);
    const achieved = Array.from({ length: 30 }, (_, n) => goal(crypto.randomUUID(), [`p:${id(n)}`, `s:${id(n)}`], { name: 'Launch the new website before spring', state: 'achieved', achieved: '2026-12-30', done: 42, total: 42, at: Date.now(), created: Date.now() }));
    expect(achievedContent(achieved).length).toBeLessThan(GOAL_BUDGET);
  });
});

describe('which goal a task counts in', () => {
  const goals = [goal('project', ['p:p']), goal('section', ['s:s']), goal('own', ['t:t'])];
  it('takes its own link, then its section, then its project', () => {
    expect(goalOf({ id: 't', project_id: 'p', section_id: 's' }, goals)?.id).toBe('own');
    expect(goalOf({ id: 'x', project_id: 'p', section_id: 's' }, goals)?.id).toBe('section');
    expect(goalOf({ id: 'x', project_id: 'p', section_id: null }, goals)?.id).toBe('project');
  });
  it('moves a task to another goal, to none, and back without leaving links behind', () => {
    const one = { id: 'x', project_id: 'p', section_id: null };
    const none = withTask(one, null, goals);
    expect(goalOf(one, none)).toBeUndefined();
    expect(goalOf(one, withTask(one, 'own', none))?.id).toBe('own');
    expect(withTask(one, 'project', none)).toEqual(goals);
  });
  it('gives a source to one goal at a time', () => {
    expect(withGoal(goal('new', ['p:p']), goals).find((one) => one.id === 'project')?.sources).toEqual([]);
    expect(withLink('p:p', 'section', goals).map((one) => one.sources)).toEqual([[], ['s:s', 'p:p'], ['t:t']]);
    expect(withLink('p:p', null, goals)[0].sources).toEqual([]);
  });
});

describe('progress', () => {
  it('leaves out recurring tasks and headings', () => {
    expect([task('a'), task('b', { parent_id: 'a' }), task('c', { due: { is_recurring: true } as Item['due'] }), task('d', { content: '* heading' })].map(counts)).toEqual([true, true, false, false]);
  });
  it('counts a subtask only when it was picked and nothing above it counts already', () => {
    const items = by(task('a'), task('b', { parent_id: 'a' }), task('c', { parent_id: 'b' }));
    const open = (...sources: string[]) => { const one = goal('g', sources); return progressOf(one, [one], snap({ items }), { now }).open.map((item) => item.id); };
    expect(open('t:b')).toEqual(['b']);
    expect(open('t:a', 't:b')).toEqual(['a']);
    expect(open('t:a', 't:c')).toEqual(['a']);
    expect(open('p:p', 't:b')).toEqual(['a']);
    const done = { items: by(task('a'), task('b', { parent_id: 'a', checked: true })) };
    expect(settleTasks(goal('g', ['t:b']), done).sources).toEqual(['d:b']);
    expect(settleTasks(goal('g', ['t:a', 't:b']), done).sources).toEqual(['t:a']);
  });
  it('lists recurring tasks apart from the score', () => {
    const one = goal('a', ['p:p']);
    const daily = task('daily', { due: { date: '2026-12-31', is_recurring: true } as Item['due'] });
    expect(progressOf(one, [one], snap({ items: by(task('x'), daily) }), { now })).toMatchObject({ open: [{ id: 'x' }], recurring: [{ id: 'daily' }], total: 1 });
  });
  it('adds the counts of the sections, without those of another goal', () => {
    const snapshot = snap({
      items: by(task('a'), task('b', { section_id: 's1' }), task('c', { section_id: 's2' })),
      sections: by({ id: 's1', project_id: 'p' }, { id: 's2', project_id: 'p' }) as unknown as Snapshot['sections'],
      completedProjectCounts: { p: 10 }, completedSectionCounts: { s1: 3, s2: 5 },
    });
    const one = goal('a', ['p:p', 's:s1']);
    expect(progressOf(one, [one], snapshot, { now })).toMatchObject({ done: 18, total: 21 });
    const other = goal('b', ['s:s2']);
    expect(progressOf(one, [one, other], snapshot, { now })).toMatchObject({ done: 13, total: 15 });
    expect(progressOf(other, [one, other], snapshot, { now })).toMatchObject({ done: 5, total: 6 });
  });
  it('counts a linked task once completed, and no longer once reopened', () => {
    const one = goal('a', ['t:x', 'd:y', 't:gone']);
    const read = (checked: boolean) => progressOf(one, [one], snap({ items: by(task('x', { checked })) }), { now });
    expect(read(true)).toMatchObject({ done: 2, total: 2, status: 'finished' });
    expect(read(false)).toMatchObject({ done: 1, total: 2 });
  });
  it('is on track with something planned this week or done lately', () => {
    const one = goal('a', ['p:p']);
    const status = (item: Item, recent = [] as Item[]) => progressOf(one, [one], snap({ items: by(item) }), { now, recent }).status;
    expect(status(task('x'))).toBe('attention');
    expect(status(task('x', { due: { date: '2026-12-31' } as Item['due'] }))).toBe('track');
    expect(status(task('x'), [task('z')])).toBe('track');
  });
  it('settles a linked task once, and never again', () => {
    const one = goal('a', ['t:x', 't:open', 't:unknown', 't:inside', 'p:q']);
    const snapshot = snap({ items: by(task('open'), task('inside', { project_id: 'q', checked: true })) });
    const settled = settleTasks(one, snapshot, [task('x')]);
    expect(settled.sources).toEqual(['d:x', 't:open', 't:unknown', 'p:q']);
    expect(settleTasks(settled, snapshot, [task('x')])).toBe(settled);
  });
});
