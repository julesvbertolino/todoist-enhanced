import { test, expect, rows, go } from './demo';

test('the calendar stays visible and has six fixed weeks while paging', async ({ demo: page }) => {
  await rows(page).first().focus();
  await page.keyboard.press('ControlOrMeta+s');
  const menu = page.locator('.rowmenu.schedulemenu');
  const grid = menu.locator('.datepanel-grid');
  await expect(grid.locator('.dateday')).toHaveCount(42);
  const height = await grid.evaluate(el => el.getBoundingClientRect().height);
  await menu.getByRole('button', { name: 'Next month' }).click();
  await expect(grid.locator('.dateday')).toHaveCount(42);
  expect(await grid.evaluate(el => el.getBoundingClientRect().height)).toBe(height);
});

test('the row context menu offers Today first and sets it', async ({ demo: page }) => {
  const task = rows(page).first();
  await task.click({ button: 'right' });
  const shortcuts = page.locator('.rowmenu .task-date-shortcuts');
  await expect(shortcuts.locator('button')).toHaveCount(7);
  await expect(shortcuts.locator('button').first()).toHaveAttribute('aria-label', 'Today');
  await shortcuts.getByRole('button', { name: 'Today' }).click();
  await expect(shortcuts).toHaveCount(0);
});

test.describe('phone menus', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  test('the seven quick actions remain tappable on a narrow phone', async ({ demo: page }) => {
    await rows(page).first().click({ button: 'right' });
    const buttons = page.locator('.rowmenu .task-date-shortcuts button');
    await expect(buttons).toHaveCount(7);
    for (const button of await buttons.all()) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
  });
});

test('a bounded Insights date disables days beyond today', async ({ demo: page }) => {
  await go(page, '#/insights');
  await page.locator('.periodbar').getByRole('button', { name: 'Custom', exact: true }).click();
  await page.locator('.rangefield').first().locator('.datefield button').click();
  const picker = page.locator('.datepanel');
  await expect(picker.locator('.datepanel-grid')).toBeVisible();
  await expect(picker.locator('.dateday:disabled').first()).toBeDisabled();
  const next = picker.getByRole('button', { name: 'Next month' });
  for (let month = 0; month < 12 && await next.isEnabled(); month += 1) await next.click();
  await expect(next).toBeDisabled();
});

test('a deadline can be removed from the row menu', async ({ demo: page }) => {
  const id = await page.evaluate(() => {
    const store = (window as unknown as { __store: { getState: () => any; setState: (value: any) => void } }).__store; // eslint-disable-line @typescript-eslint/no-explicit-any
    const state = store.getState();
    const first = Object.values(state.snapshot.items).find((item: any) => !item.checked && !item.is_deleted) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    store.setState({ snapshot: { ...state.snapshot, items: { ...state.snapshot.items, [first.id]: { ...first, deadline: { date: '2026-12-20', lang: 'en' } } } } });
    return first.id as string;
  });
  const task = page.locator(`.screen.active [data-task-id="${id}"]`).first();
  await task.click({ button: 'right' });
  await page.locator('.rowmenu').getByRole('button', { name: 'Deadline', exact: true }).click();
  await page.locator('.schedulemenu').getByRole('button', { name: 'No deadline' }).click();
  await expect.poll(() => page.evaluate((taskId) => (window as unknown as { __store: { getState: () => any } }).__store.getState().snapshot.items[taskId].deadline, id)).toBeNull(); // eslint-disable-line @typescript-eslint/no-explicit-any
});
