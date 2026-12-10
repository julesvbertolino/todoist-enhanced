import { test, expect, go } from './demo';

/**
 * #668: the … button of a task and its right-click open one menu, so they
 * list the same entries in the same order.
 */

async function entries(menu: import('@playwright/test').Locator) {
  return menu.locator('.opt, .task-quick-label, .task-date-shortcuts button, .task-priority-shortcuts button')
    .evaluateAll((nodes) => nodes.map((node) => (node.getAttribute('aria-label') || node.textContent || '').trim()));
}

test('#668 the … menu lists what the right-click menu lists', async ({ demo: page }) => {
  await go(page, '#/project/site');
  const row = page.locator('.screen.active [data-task-id]').nth(1);
  await row.hover();
  await row.locator('.row-more').click();
  const menu = page.locator('.rowmenu');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Move to project' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Deadline' })).toBeVisible();
  const fromButton = await entries(menu);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  await row.locator('.ttitle').click({ button: 'right' });
  await expect(menu).toBeVisible();
  expect(await entries(menu)).toEqual(fromButton);
});

test('#668 a submenu opened from … leads back to the list', async ({ demo: page }) => {
  await go(page, '#/project/site');
  const row = page.locator('.screen.active [data-task-id]').nth(1);
  await row.hover();
  await row.locator('.row-more').click();
  await page.locator('.rowmenu').getByRole('button', { name: 'Move to project' }).click();
  await page.locator('.rowmenu').getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.rowmenu').getByRole('button', { name: 'Deadline' })).toBeVisible();
});

test('#668 the … menu stays inside a short window and scrolls', async ({ demo: page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await go(page, '#/project/site');
  const row = page.locator('.screen.active [data-task-id]').nth(1);
  await row.hover();
  await row.locator('.row-more').click();
  const box = (await page.locator('.rowmenu').boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(420);
});
