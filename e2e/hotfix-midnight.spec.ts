import { test, expect, go } from './demo';

test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Uses the development fixture store');
test('My Week advances at midnight without a data sync', async ({ demo: page }) => {
  await page.clock.install({ time: new Date(2026, 11, 1, 23, 59, 0) });
  await go(page, '#/inbox');
  await page.evaluate(() => {
    const store = (window as any).__store; // eslint-disable-line @typescript-eslint/no-explicit-any
    const state = store.getState();
    const example = Object.values(state.snapshot.items)[0] as Record<string, unknown>;
    store.setState({ snapshot: { ...state.snapshot, items: { 'midnight-task': { ...example, id: 'midnight-task', content: 'Midnight regression', parent_id: null, checked: false, is_deleted: false, labels: [], due: { date: '2026-12-01', string: '2026-12-01', timezone: null, lang: 'en', is_recurring: false } } } } });
  });
  await go(page, '#/week');
  const task = page.locator('.screen.active [data-task-id="midnight-task"]');
  await expect(task).toBeVisible();
  await expect(task.locator('xpath=ancestor::section[contains(@class,"group")][1]')).not.toHaveClass(/accent-late/);
  await page.clock.fastForward('02:00');
  await expect(task.locator('xpath=ancestor::section[contains(@class,"group")][1]')).toHaveClass(/accent-late/);
});
