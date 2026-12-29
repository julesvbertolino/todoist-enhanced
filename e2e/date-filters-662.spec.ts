import { test, expect, go } from './demo';

test('date filters can be applied and cleared in a project', async ({ demo: page }) => {
  await go(page, '#/project/site');
  const active = page.locator('.screen.active');
  await active.getByRole('button', { name: 'Display', exact: true }).click();
  const dialog = active.getByRole('dialog', { name: 'Display', exact: true });
  await expect(dialog.getByRole('button', { name: /^Start date:/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Deadline:/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Created:/ })).toBeVisible();
  await dialog.getByRole('button', { name: /^Start date:/ }).click();
  await page.getByRole('option', { name: 'No date', exact: true }).click();
  await expect(active.getByRole('button', { name: 'Display', exact: true })).toContainText('1');
  await page.reload();
  await expect(page.locator('.screen.active').getByRole('button', { name: 'Display', exact: true })).toContainText('1');
  await page.locator('.screen.active').getByRole('button', { name: 'Display', exact: true }).click();
  await page.locator('.screen.active').getByRole('dialog', { name: 'Display', exact: true }).getByRole('button', { name: /Reset all/ }).click();
  await expect(active.getByRole('button', { name: 'Display', exact: true })).not.toContainText('1');
});

test('date-constrained pages hide their redundant start-date filter', async ({ demo: page }) => {
  for (const route of ['#/today', '#/upcoming']) {
    await go(page, route);
    const active = page.locator('.screen.active');
    await active.getByRole('button', { name: 'Display', exact: true }).click();
    await expect(active.getByRole('dialog', { name: 'Display', exact: true }).getByRole('button', { name: /^Start date:/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
  }
});
