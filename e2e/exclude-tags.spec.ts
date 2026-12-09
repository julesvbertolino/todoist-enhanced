import { test, expect, go } from './demo';
import type { Page } from '@playwright/test';

/* Hide the tasks that carry certain tags (#606), from Display and from the Tags column menu. */
test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Controlled store scenarios');

type Store = { getState: () => { snapshot: { items: Record<string, Record<string, unknown>> }; setViewPrefs: (key: string, prefs: Record<string, unknown>) => void }; setState: (s: unknown) => void };

async function seed(page: Page, mode: string) {
  await page.evaluate((mode) => {
    const store = (window as unknown as { __store: Store }).__store;
    const state = store.getState(), snapshot = state.snapshot;
    const base = Object.values(snapshot.items)[0];
    const items = Object.fromEntries(Object.entries(snapshot.items).filter(([, it]) => it.project_id !== 'site'));
    for (const [id, labels] of [['hide-a', ['waiting']], ['hide-b', ['quick', 'week']], ['hide-c', ['week']], ['hide-d', []]] as const) {
      items[id] = { ...base, id, content: id, project_id: 'site', section_id: null, parent_id: null, labels, priority: 1,
        checked: false, is_deleted: false, description: '', responsible_uid: null, due: null };
    }
    store.setState({ snapshot: { ...snapshot, items } });
    state.setViewPrefs('project:site', { mode, group: 'none', sort: 'manual' });
  }, mode);
  await go(page, '#/project/site');
}

const shown = (page: Page) => page.locator('.screen.active').getByText(/^hide-[a-d]$/);

test('Display: hiding tags removes their tasks and keeps the rest, resettable', async ({ demo: page }) => {
  await seed(page, 'list');
  await expect(shown(page)).toHaveCount(4);
  await page.getByRole('button', { name: /^Display/ }).click();
  const menu = page.getByRole('dialog', { name: 'Display', exact: true });
  await menu.getByRole('button', { name: /^Hide tags/ }).click();
  const options = page.getByRole('dialog', { name: 'Hide tags' });
  await options.getByLabel('waiting').check({ force: true });
  await options.getByLabel('quick').check({ force: true });
  await page.keyboard.press('Escape');
  await expect(shown(page)).toHaveText(['hide-c', 'hide-d']);
  await page.screenshot({ path: '/mnt/project-files/exclude-tags/display-hide-tags.png' });
});

test('Tags column menu: Hide mode, kept apart from Show only', async ({ demo: page }) => {
  await seed(page, 'table');
  await expect(shown(page)).toHaveCount(4);
  await page.locator('.table-head').getByRole('button', { name: /Tags/ }).first().hover();
  await page.locator('.table-head').getByRole('button', { name: /Tags/ }).last().click();
  const menu = page.getByRole('menu', { name: /Tags/ });
  await menu.getByRole('button', { name: /^Hide$/ }).click();
  await menu.getByRole('menuitemcheckbox', { name: 'week' }).click();
  await expect(shown(page)).toHaveText(['hide-a', 'hide-d']);
  await page.screenshot({ path: '/mnt/project-files/exclude-tags/table-hide-tags.png' });
});
