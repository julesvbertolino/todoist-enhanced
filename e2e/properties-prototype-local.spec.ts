import { test, expect } from '@playwright/test';

test('all property designs appear in the actual display, settings and setup contexts', async ({ page }) => {
  test.skip(process.env.PLAYWRIGHT_DEV !== '1');
  await page.addInitScript(() => { localStorage.setItem('skipSetup', '1'); localStorage.setItem('e2eLegacyDemo', '1'); });
  await page.goto('/?properties-prototype=1#/project/site');
  await page.getByRole('button', { name: 'Explore with demo data' }).click();
  const controls = page.getByRole('group', { name: 'Variante de propriétés' });
  await expect(controls).toBeVisible();
  await page.locator('.screen.active').getByRole('button', { name: 'Display', exact: true }).click();
  const menu = page.locator('.screen.active').getByRole('dialog', { name: 'Display', exact: true });
  await expect(menu.locator('.detailschips')).toBeVisible();
  for (const [label, value] of [['B · Liste', 'rows'], ['C · Tuiles', 'tiles'], ['A · Pastilles', 'chips']]) {
    await controls.getByRole('button', { name: label }).click();
    await expect(page.locator('html')).toHaveAttribute('data-properties-prototype', value);
    await expect(menu.locator('.detailschips')).toBeVisible();
  }
  await page.evaluate(() => { window.location.hash = '#/settings'; });
  await expect(page.locator('.screen.active #lists .detailschips')).toBeVisible();
  await page.getByRole('button', { name: 'Setup', exact: true }).click();
  await expect(page.locator('.setup')).toBeVisible();
  for (let i = 0; i < 10 && await page.locator('.setup .detailschips').count() === 0; i++) {
    const next = page.locator('.setup').getByRole('button', { name: 'Continue' });
    if (await next.isDisabled()) await page.locator('.setup .estimate-toggle').getByRole('radio').first().click();
    await next.click();
    await page.waitForTimeout(300);
  }
  await expect(page.locator('.setup .detailschips')).toBeVisible();
  await controls.getByRole('button', { name: 'B · Liste' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-properties-prototype', 'rows');
});
