import { test, expect, go } from './demo';
import type { Page } from '@playwright/test';

/* A card dropped on a board column of a grouping takes that column's meaning: a priority, a day. */
test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Controlled store scenarios');

type Store = { getState: () => { snapshot: { items: Record<string, Record<string, unknown>> }; setViewPrefs: (key: string, prefs: Record<string, unknown>) => void }; setState: (s: unknown) => void };

async function board(page: Page, group: string, sort: string) {
  await page.evaluate(([group, sort]) => {
    const store = (window as unknown as { __store: Store }).__store;
    const state = store.getState(), snapshot = state.snapshot;
    const base = Object.values(snapshot.items)[0];
    const items = Object.fromEntries(Object.entries(snapshot.items).filter(([, it]) => it.project_id !== 'site'));
    const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
    for (const [id, priority, offset, label] of [['drop-a', 2, 1, 'home'], ['drop-b', 3, 2, 'work'], ['drop-c', 4, 3, 'home']] as const) {
      items[id] = { ...base, id, content: id, project_id: 'site', section_id: 's-todo', parent_id: null, labels: [label], priority,
        checked: false, is_deleted: false, description: '', responsible_uid: null,
        due: { date: day(offset), string: day(offset), timezone: null, lang: 'en', is_recurring: false } };
    }
    store.setState({ snapshot: { ...snapshot, items } });
    state.setViewPrefs('project:site', { mode: 'board', group, sort });
  }, [group, sort]);
  await go(page, '#/project/site');
}

const field = (page: Page, id: string, key: string) =>
  page.evaluate(([id, key]) => (window as unknown as { __store: Store }).__store.getState().snapshot.items[id][key], [id, key]);

async function drag(page: Page, from: string, to: ReturnType<Page['locator']>) {
  const a = (await page.locator(`[data-task-id="${from}"]`).boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + 70, a.y + 12);
  await page.mouse.down();
  await page.mouse.move(a.x + 80, a.y + 12, { steps: 5 });
  await page.mouse.move(b.x + b.width / 2, b.y + 60, { steps: 20 });
  return async () => { await page.mouse.up(); };
}

for (const sort of ['priority', 'manual']) {
  test(`dropping a card on another priority column sets that priority (${sort} sort), and Undo puts it back`, async ({ demo: page }) => {
    await board(page, 'priority', sort);
    const column = page.locator('.board .col').filter({ has: page.locator('strong', { hasText: /^P1$/ }) });
    const release = await drag(page, 'drop-a', column);
    await release();
    // Todoist writes P1 as 4.
    await expect.poll(() => field(page, 'drop-a', 'priority')).toBe(4);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => field(page, 'drop-a', 'priority')).toBe(2);
  });
}

test('dropping a card on a day column dates it for that day', async ({ demo: page }) => {
  await board(page, 'day', 'priority');
  const target = await field(page, 'drop-c', 'due') as { date: string };
  const column = page.locator('.board .col').filter({ has: page.locator('[data-task-id="drop-c"]') });
  const other = page.locator('.board .col').filter({ has: page.locator('[data-task-id="drop-a"]') });
  expect(await column.count()).toBe(1);
  const release = await drag(page, 'drop-c', other);
  await release();
  const a = await field(page, 'drop-a', 'due') as { date: string };
  await expect.poll(async () => ((await field(page, 'drop-c', 'due')) as { date: string }).date).toBe(a.date);
  expect(target.date).not.toBe(a.date);
});

test('a tag column takes no drop: it is dimmed while a card is carried and nothing changes', async ({ demo: page }) => {
  await board(page, 'label', 'priority');
  const other = page.locator('.board .col').filter({ has: page.locator('[data-task-id="drop-b"]') });
  const release = await drag(page, 'drop-a', other);
  await expect(other).toHaveClass(/not-target/);
  await release();
  expect(await field(page, 'drop-a', 'labels')).toEqual(['home']);
});
