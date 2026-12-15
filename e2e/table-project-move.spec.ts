import { test, expect, go } from './demo';

test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Run npm run e2e:release for the controlled development fixtures');

/** Clicking a task's project in the table opens the same move menu as ⋯ and V. */
test('clicking the project cell of a table row opens the move menu and moves the task', async ({ demo: page }) => {
  await page.evaluate(() => {
    const store = (window as unknown as { __store: { getState: () => any; setState: (value: any) => void } }).__store; // eslint-disable-line @typescript-eslint/no-explicit-any
    const state = store.getState(), sample = Object.values(state.snapshot.items)[0] as Record<string, unknown>;
    const today = new Date();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const task = { ...sample, id: 'pick-project', content: 'Pick a project', parent_id: null, section_id: null, project_id: state.snapshot.user.inbox_project_id, checked: false, is_deleted: false, labels: [], due: { date, lang: 'en', timezone: null, string: date, is_recurring: false } };
    store.setState({ snapshot: { ...state.snapshot, items: { [task.id]: task } }, prefs: { ...state.prefs, views: {} } });
    store.getState().setViewPrefs('filter:f3', { mode: 'table', group: 'none', tableColumns: ['title', 'date', 'project'] });
  });
  await go(page, '#/filter/f3');
  const row = page.locator('.screen.active [data-task-id="pick-project"]');
  await expect(row).toBeVisible();
  const cell = row.locator('.proj-pick');
  await expect(cell).toBeVisible();
  await cell.click();
  const menu = page.locator('.rowmenu.movemenu');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Back' })).toHaveCount(0);
  await menu.locator('input').fill('a');
  const target = menu.locator('.opt:not(.current)').first();
  await target.click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.toast, [role="status"]').filter({ hasText: /moved/i }).first()).toBeVisible();
});
