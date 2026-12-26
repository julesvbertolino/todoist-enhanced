import { describe, expect, it } from 'vitest';
import { datedRoots, groupItems, groupRoots, labelCounts, labelRoots, projectRanks, projectTree, pullQuick, sortItems } from './selectors';
import { emptySnapshot, type Project, type Section, type Snapshot } from '@/domain/types';
import { due, item } from '@/test/items';

const project = (id: string, child_order: number, extra: Partial<Project> = {}): Project => ({
  id, name: id, color: 'grey', parent_id: null, child_order,
  is_archived: false, is_deleted: false, is_favorite: false, workspace_id: null, ...extra,
});
const section = (id: string, project_id: string, section_order: number): Section => ({
  id, project_id, name: id, section_order, is_archived: false, is_deleted: false,
});

const snapshot: Snapshot = {
  ...emptySnapshot(),
  projects: {
    inbox: project('inbox', 0, { inbox_project: true }),
    home: project('home', 1),
    folder: project('folder', 2, { is_folder: true }),
    site: project('site', 1, { parent_id: 'folder' }),
    work: project('work', 3),
  },
  sections: {
    later: section('later', 'home', 2),
    first: section('first', 'home', 1),
    design: section('design', 'site', 1),
  },
};

const labels = {
  none: '', noProject: 'No project', noSection: 'No section', noEstimate: '', noLabel: '',
  priority: (p: number) => `P${p}`, day: () => '', scheduled: '', available: '',
};

/* The case reported: grouped by project and sorted by priority, the project
   holding a P1 went to the top. */
const tasks = [
  item({ id: 'w', project_id: 'work', priority: 4 }),
  item({ id: 's', project_id: 'site', section_id: 'design', priority: 1 }),
  item({ id: 'h1', project_id: 'home', section_id: 'later', priority: 2 }),
  item({ id: 'h2', project_id: 'home', section_id: 'first', priority: 3 }),
  item({ id: 'h3', project_id: 'home', priority: 1 }),
  item({ id: 'i', project_id: 'inbox', priority: 1 }),
];
const sorted = sortItems(tasks, 'priority', () => []);
const keys = (group: Parameters<typeof groupItems>[1]) =>
  groupItems(sorted, group, snapshot, labels).map((g) => g.key);

describe('groupItems', () => {
  it('lists projects in sidebar order whatever the sort', () => {
    expect(keys('project')).toEqual(['inbox', 'home', 'site', 'work']);
  });

  it('sorts the tasks inside each project', () => {
    const home = groupItems(sorted, 'project', snapshot, labels).find((g) => g.key === 'home')!;
    expect(home.items.map((task) => task.id)).toEqual(['h2', 'h1', 'h3']);
  });

  it('lists sections by project, then section order, with no section first', () => {
    expect(keys('section')).toEqual(['none', 'first', 'later', 'design']);
  });

  it('lists priorities from P1 to P4', () => {
    expect(keys('priority')).toEqual(['p1', 'p2', 'p3', 'p4']);
  });
});

describe('sortItems by priority (#98 follow-up)', () => {
  const due = (date: string) => ({ date, is_recurring: false, string: '', lang: 'en', timezone: null });

  it('breaks a tie between same-priority tasks by their date, soonest first', () => {
    const items = [
      item({ id: 'later', priority: 4, due: due('2026-10-05') }),
      item({ id: 'sooner', priority: 4, due: due('2026-10-01') }),
      item({ id: 'undated', priority: 4 }),
    ];
    expect(sortItems(items, 'priority', () => []).map((i) => i.id))
      .toEqual(['sooner', 'later', 'undated']);
  });

  it('still puts a higher priority first, whatever its date', () => {
    const items = [
      item({ id: 'p2-soon', priority: 3, due: due('2026-10-01') }),
      item({ id: 'p1-late', priority: 4, due: due('2026-10-20') }),
    ];
    expect(sortItems(items, 'priority', () => []).map((i) => i.id)).toEqual(['p1-late', 'p2-soon']);
  });
});

describe('sortItems in a list drawn from several projects (#182)', () => {
  const today = due('2026-10-08');
  const ids = (list: ReturnType<typeof item>[], sort: 'priority' | 'due' | 'alphabetical' = 'priority') =>
    sortItems(list, sort, () => [], 'day', snapshot).map((i) => i.id);

  it('puts the project listed higher in the sidebar first at equal priority and date', () => {
    const list = [
      item({ id: 'work', project_id: 'work', priority: 3, due: today, added_at: '2026-01-01T00:00:00Z' }),
      item({ id: 'home', project_id: 'home', priority: 3, due: today, added_at: '2026-02-01T00:00:00Z' }),
      item({ id: 'inbox', project_id: 'inbox', priority: 3, due: today, added_at: '2026-03-01T00:00:00Z' }),
      item({ id: 'site', project_id: 'site', priority: 3, due: today, added_at: '2026-04-01T00:00:00Z' }),
    ];
    // Inbox leads, then the sidebar from top to bottom, a nested project right after its folder.
    expect(ids(list)).toEqual(['inbox', 'home', 'site', 'work']);
    expect(ids(list, 'due')).toEqual(['inbox', 'home', 'site', 'work']);
  });

  it('keeps priority and date ahead of the project', () => {
    const list = [
      item({ id: 'home-p3', project_id: 'home', priority: 3, due: today }),
      item({ id: 'work-p4', project_id: 'work', priority: 4, due: today }),
      item({ id: 'work-sooner', project_id: 'work', priority: 3, due: due('2026-10-07') }),
    ];
    expect(ids(list)).toEqual(['work-p4', 'work-sooner', 'home-p3']);
  });

  it('puts the project ahead of a hand-made order, except in the manual sort', () => {
    const list = [
      item({ id: 'home', project_id: 'home', priority: 3, due: today }),
      item({ id: 'work', project_id: 'work', priority: 3, due: today, day_order: 1 }),
    ];
    expect(ids(list)).toEqual(['home', 'work']);
    expect(sortItems(list, 'manual', () => [], 'day', snapshot).map((i) => i.id)).toEqual(['work', 'home']);
  });

  it('puts a timed task before an untimed one of the same day and priority', () => {
    const list = [
      item({ id: 'untimed', project_id: 'home', priority: 4, due: today }),
      item({ id: 'timed', project_id: 'work', priority: 4, due: due('2026-10-08T07:00:00') }),
    ];
    expect(ids(list, 'due')).toEqual(['timed', 'untimed']);
  });

  it('keeps the order within one project, and other sorts untouched', () => {
    const list = [
      item({ id: 'b', content: 'b', project_id: 'work', priority: 3, due: today, added_at: '2026-02-01T00:00:00Z' }),
      item({ id: 'a', content: 'a', project_id: 'home', priority: 3, due: today, added_at: '2026-03-01T00:00:00Z' }),
      item({ id: 'c', content: 'c', project_id: 'home', priority: 3, due: today, added_at: '2026-01-01T00:00:00Z' }),
    ];
    expect(ids(list)).toEqual(['c', 'a', 'b']);
    expect(ids(list, 'alphabetical')).toEqual(['a', 'b', 'c']);
  });

  it('puts a project that is not in the sidebar after the others', () => {
    const list = [
      item({ id: 'ghost', project_id: 'gone', priority: 3, due: today }),
      item({ id: 'work', project_id: 'work', priority: 3, due: today }),
    ];
    expect(ids(list)).toEqual(['work', 'ghost']);
  });
});

describe('pullQuick (#154)', () => {
  const now = new Date(2026, 9, 7, 12, 0, 0);
  const none = () => [];
  const page = [
    item({ id: 'a', labels: ['est-4'], priority: 1, child_order: 3 }),
    item({ id: 'b', labels: ['est-2'], priority: 4, child_order: 2 }),
    item({ id: 'c', labels: ['est-30'], child_order: 1 }),
    item({ id: 'later', labels: ['est-2'], due: due('2026-10-20') }),
  ];

  it('takes the quick tasks that can be done now and leaves the rest in order', () => {
    const { quick, rest } = pullQuick(page, true, 'manual', none, 'project', snapshot, now);
    expect(quick.map((task) => task.id)).toEqual(['b', 'a']);
    expect(rest.map((task) => task.id)).toEqual(['c', 'later']);
  });

  it("sorts the group the way the page's Display sort asks", () => {
    const { quick } = pullQuick(page, true, 'priority', none, 'project', snapshot, now);
    expect(quick.map((task) => task.id)).toEqual(['b', 'a']);
    const alphabetical = pullQuick(
      [item({ id: 'z', content: 'Zed', labels: ['est-2'] }), item({ id: 'y', content: 'Ay', labels: ['est-2'] })],
      true, 'alphabetical', none, 'project', snapshot, now,
    );
    expect(alphabetical.quick.map((task) => task.id)).toEqual(['y', 'z']);
  });

  it('takes nothing when the Quick group is off', () => {
    const { quick, rest } = pullQuick(page, false, 'manual', none, 'project', snapshot, now);
    expect(quick).toEqual([]);
    expect(rest).toBe(page);
  });
});

describe('the order of the project groups', () => {
  const account = (): Snapshot => ({
    ...emptySnapshot(),
    workspaces: { w1: { id: 'w1', name: 'Studio' }, w2: { id: 'w2', name: 'Client' } },
    projects: {
      a: { id: 'a', name: 'Mine', color: 'red', parent_id: null, child_order: 1, is_archived: false, is_deleted: false, is_favorite: false },
      b: { id: 'b', name: 'S', color: 'red', parent_id: null, child_order: 1, is_archived: false, is_deleted: false, is_favorite: false, workspace_id: 'w1' },
      c: { id: 'c', name: 'C', color: 'red', parent_id: null, child_order: 1, is_archived: false, is_deleted: false, is_favorite: false, workspace_id: 'w2' },
    },
  });
  const keys = (order?: string[]) => projectTree(account(), order).map((g) => g.workspaceId ?? 'personal');

  it('leads with the personal space until the person says otherwise', () => {
    expect(keys()).toEqual(['personal', 'w1', 'w2']);
  });

  it('follows the order given, and puts a group not placed yet after the ones that are', () => {
    expect(keys(['w2', 'personal', 'w1'])).toEqual(['w2', 'personal', 'w1']);
    expect(keys(['w2'])).toEqual(['w2', 'personal', 'w1']);
    expect(keys(['gone', 'w1'])).toEqual(['w1', 'personal', 'w2']);
  });
});

describe('datedRoots (#1)', () => {
  const snap = (items: ReturnType<typeof item>[]): Snapshot => ({ ...emptySnapshot(), items: Object.fromEntries(items.map((i) => [i.id, i])) });

  it('lifts a dated subtask whose parent has no date', () => {
    const parent = item({ id: 'p', due: null, labels: [] });
    const a = item({ id: 'a', parent_id: 'p', due: due('2026-10-10') });
    const b = item({ id: 'b', parent_id: 'p', due: null });
    expect(datedRoots([parent, a, b], snap([parent, a, b])).map((i) => i.id)).toEqual(['p', 'a']);
  });

  it('lifts a subtask dated today under a parent dated tomorrow', () => {
    const parent = item({ id: 'p', due: due('2999-01-02') });
    const a = item({ id: 'a', parent_id: 'p', due: due('2999-01-01') });
    expect(datedRoots([parent, a], snap([parent, a])).map((i) => i.id)).toEqual(['p', 'a']);
  });

  it('leaves a subtask under its parent on the same day, so nothing shows twice', () => {
    const parent = item({ id: 'p', due: due('2999-01-02') });
    const a = item({ id: 'a', parent_id: 'p', due: due('2999-01-02') });
    expect(datedRoots([parent, a], snap([parent, a])).map((i) => i.id)).toEqual(['p']);
  });
});

describe('datedRoots with the Quick group while grouped (#506)', () => {
  const day = due(new Date().toISOString().slice(0, 10));
  const snap = (items: ReturnType<typeof item>[]): Snapshot => ({ ...emptySnapshot(), items: Object.fromEntries(items.map((i) => [i.id, i])) });
  const parent = item({ id: 'p', priority: 3, due: day, labels: ['est-30'] });
  const child = item({ id: 'q', parent_id: 'p', priority: 3, due: day, labels: ['est-2'] });
  const ids = (layout: boolean | 'quick') => datedRoots([parent, child], snap([parent, child]), 'priority', { layout, quick: true }).map((i) => i.id);

  it('lists a quick subtask on its own, in Quick, when it is grouped', () => {
    expect(ids('quick')).toEqual(['p', 'q']);
  });

  it('keeps it nested once when the Quick group is off', () => {
    expect(ids(false)).toEqual(['p']);
  });
});

describe('datedRoots grouped by an attribute (#405)', () => {
  const snap = (items: ReturnType<typeof item>[]): Snapshot => ({ ...emptySnapshot(), items: Object.fromEntries(items.map((i) => [i.id, i])) });
  const ids = (list: ReturnType<typeof item>[], group: Parameters<typeof datedRoots>[2]) => datedRoots(list, snap(list), group).map((i) => i.id);

  it('lifts a P2 subtask due the same day as a P4 parent when grouped by priority', () => {
    const parent = item({ id: 'p', priority: 1, due: due('2999-01-01') });
    const a = item({ id: 'a', parent_id: 'p', priority: 3, due: due('2999-01-01') });
    expect(ids([parent, a], 'priority')).toEqual(['p', 'a']);
  });

  it('keeps it nested once when the priority is the same, or when nothing is grouped', () => {
    const parent = item({ id: 'p', priority: 3, due: due('2999-01-01') });
    const same = item({ id: 'a', parent_id: 'p', priority: 3, due: due('2999-01-01') });
    const other = item({ id: 'b', parent_id: 'p', priority: 1, due: due('2999-01-01') });
    expect(ids([parent, same], 'priority')).toEqual(['p']);
    expect(ids([parent, other], 'none')).toEqual(['p']);
  });

  it('applies to project and tag groups too', () => {
    const parent = item({ id: 'p', project_id: 'x', labels: ['a'], due: due('2999-01-01') });
    const elsewhere = item({ id: 'a', parent_id: 'p', project_id: 'y', labels: ['a'], due: due('2999-01-01') });
    const tagged = item({ id: 'b', parent_id: 'p', project_id: 'x', labels: ['b'], due: due('2999-01-01') });
    const covered = item({ id: 'c', parent_id: 'p', project_id: 'x', labels: ['a'], due: due('2999-01-01') });
    expect(ids([parent, elsewhere], 'project')).toEqual(['p', 'a']);
    expect(ids([parent, tagged], 'label')).toEqual(['p', 'b']);
    expect(ids([parent, covered], 'label')).toEqual(['p']);
  });

  it('lists a subtask tagged for the week on its own, under a parent dated today', () => {
    const today = item({ id: 't', due: due(new Date().toISOString().slice(0, 10)) });
    const week = item({ id: 'w', parent_id: 't', labels: ['week'] });
    const plain = item({ id: 'x', parent_id: 't' });
    expect(ids([today, week, plain], 'none')).toEqual(['t', 'w']);
  });

  it('puts every subtask away when Show subtasks is off', () => {
    const top = item({ id: 'p', priority: 1, due: due('2999-01-01') });
    const child = item({ id: 'c', parent_id: 'p', priority: 3, due: due('2999-01-01') });
    expect(datedRoots([top, child], snap([top, child]), 'priority', { subtasks: false }).map((i) => i.id)).toEqual(['p']);
  });

  it('leaves an undated subtask under its parent', () => {
    const parent = item({ id: 'p', priority: 1, due: due('2999-01-01') });
    const a = item({ id: 'a', parent_id: 'p', priority: 4, due: null });
    expect(ids([parent, a], 'priority')).toEqual(['p']);
  });
});

describe('groupRoots (#405)', () => {
  const ids = (list: ReturnType<typeof item>[], group: Parameters<typeof groupRoots>[1]) => groupRoots(list, group).map((i) => i.id);
  const parent = item({ id: 'p', priority: 1, due: due('2999-01-01') });

  it('lists a P2 subtask of a P1 task in its own group, and keeps it under its parent', () => {
    const child = item({ id: 'c', parent_id: 'p', priority: 3, due: due('2999-01-01') });
    expect(ids([parent, child], 'priority')).toEqual(['p', 'c']);
    expect(ids([parent, child], 'none')).toEqual(['p']);
  });

  it('lists a subtask on its own day when its parent is on another', () => {
    const child = item({ id: 'c', parent_id: 'p', due: due('2999-01-05') });
    expect(ids([parent, child], 'day')).toEqual(['p', 'c']);
    expect(ids([parent, item({ id: 'd', parent_id: 'p', due: due('2999-01-01') })], 'day')).toEqual(['p']);
  });
});

describe('labelRoots (#402)', () => {
  const snap = (items: ReturnType<typeof item>[]): Snapshot => ({ ...emptySnapshot(), items: Object.fromEntries(items.map((i) => [i.id, i])) });
  const name = '📅 Réunion équipe';

  it('lists a tagged subtask whose parent is not tagged', () => {
    const parent = item({ id: 'p' });
    const a = item({ id: 'a', parent_id: 'p', labels: [name] });
    expect(labelRoots([parent, a], name, snap([parent, a])).map((i) => i.id)).toEqual(['a']);
  });

  it('lists a task nested under a tagged parent once, under the parent', () => {
    const parent = item({ id: 'p', labels: [name] });
    const a = item({ id: 'a', parent_id: 'p', labels: [name] });
    expect(labelRoots([parent, a], name, snap([parent, a])).map((i) => i.id)).toEqual(['p']);
  });
});

describe('the tie between projects follows the sidebar (#407)', () => {
  const spaces: Snapshot = {
    ...emptySnapshot(),
    projects: { mine: project('mine', 1), team: project('team', 1, { workspace_id: 'w1' }) },
    workspaces: { w1: { id: 'w1', name: 'Studio' } },
  };

  it('puts a space above My projects when the sidebar does', () => {
    const tied = [item({ id: 'a', project_id: 'mine' }), item({ id: 'b', project_id: 'team' })];
    const order = (workspaces: string[]) => sortItems(tied, 'smart', () => [], 'day', spaces, workspaces).map((i) => i.id);
    expect(order([])).toEqual(['a', 'b']);
    expect(order(['w1', 'personal'])).toEqual(['b', 'a']);
    expect(projectRanks(spaces, ['w1', 'personal']).get('team')).toBeLessThan(projectRanks(spaces, ['w1', 'personal']).get('mine')!);
  });
});

describe('projectTree keeps empty spaces (#13)', () => {
  it('shows a workspace with no project, and the personal space with none', () => {
    const tree = projectTree({ ...emptySnapshot(), workspaces: { w1: { id: 'w1', name: 'Studio' } } });
    expect(tree.map((g) => [g.workspaceId, g.roots.length])).toEqual([[null, 0], ['w1', 0]]);
  });
});


describe('native team folder hierarchy', () => {
  it('nests projects using folder_id, keeps empty folders and preserves personal project nesting', () => {
    const data = { ...snapshot, workspaces: { team: { id: 'team', name: 'Team' } },
      folders: { native: { id: 'native', name: 'Native', workspace_id: 'team', child_order: 1 }, empty: { id: 'empty', name: 'Empty', workspace_id: 'team', child_order: 2 } },
      projects: { ...snapshot.projects, child: project('child', 1, { workspace_id: 'team', folder_id: 'native' }), loose: project('loose', 3, { workspace_id: 'team' }) } };
    const tree = projectTree(data);
    const team = tree.find((g) => g.workspaceId === 'team')!;
    expect(team.roots.map((n) => n.project.id)).toEqual(['native', 'empty', 'loose']);
    expect(team.roots[0].nativeFolder).toBe(true);
    expect(team.roots[0].children.map((n) => n.project.id)).toEqual(['child']);
    expect(tree[0].roots.find((n) => n.project.id === 'folder')?.children[0].project.id).toBe('site');
  });
});

describe('filter date grouping', () => {
  it('puts past dates and deadline-only tasks in one Overdue group before upcoming days', () => {
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    const format = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const groups = groupItems([
      item({ id: 'future', due: due(format(tomorrow)) }),
      item({ id: 'old', due: due('2020-01-01') }),
      item({ id: 'older', due: due('2019-01-01') }),
      item({ id: 'deadline-only', due: null, deadline: { date: '2020-02-01', lang: 'en' } }),
      item({ id: 'undated', due: null }),
    ], 'day', snapshot, { ...labels, overdue: 'Overdue', day: (date) => date ? format(date) : 'No date' });
    expect(groups.map((group) => group.key)).toEqual(['overdue', 'none', format(tomorrow)]);
    expect(groups[0].items.map((task) => task.id)).toEqual(['old', 'older', 'deadline-only']);
    expect(groups[2].title).toBe(format(tomorrow));
  });
});

describe('date group titles', () => {
  it('names each group at its own grain, with undated tasks first', () => {
    const named = { ...labels, day: (date: Date | null) => date ? `day ${date.getDate()}` : 'No date', month: (date: Date) => `month ${date.getMonth() + 1}`, year: (date: Date) => `year ${date.getFullYear()}` };
    const items = [item({ id: 'a', due: due('2031-05-02') }), item({ id: 'b', due: due('2031-05-09') }), item({ id: 'c', due: null })];
    expect(groupItems(items, 'day', snapshot, named).map((g) => g.title)).toEqual(['No date', 'day 2', 'day 9']);
    expect(groupItems(items, 'month', snapshot, named).map((g) => g.title)).toEqual(['No date', 'month 5']);
    expect(groupItems(items, 'year', snapshot, named).map((g) => g.title)).toEqual(['No date', 'year 2031']);
  });
});

describe('alphabetical sort', () => {
  it('reads an uncompletable task by the title it shows, not by its "* " marker', () => {
    const list = [item({ id: 'u', content: '* U header' }), item({ id: 't2', content: 'T two' }), item({ id: 't1', content: 'T one' })];
    expect(sortItems(list, 'alphabetical', () => []).map((i) => i.id)).toEqual(['t1', 't2', 'u']);
  });
});

it('counts tag roots once across casing, hidden ancestors and non-completable headings', () => {
  const parent = item({ id: 'p', labels: ['Work', 'WORK'] });
  const hidden = item({ id: 'h', parent_id: 'p', checked: true });
  const child = item({ id: 'c', parent_id: 'h', labels: ['work', 'Home'] });
  const heading = item({ id: 'title', content: '* Info', labels: ['home'] });
  const items = [parent, child, heading];
  const data = { ...snapshot, items: { p: parent, h: hidden, c: child, title: heading } };
  expect(labelCounts(items, data)).toEqual(new Map([['work', 1], ['home', 1]]));
  expect(labelCounts([child], data).get('work')).toBe(1);
});
