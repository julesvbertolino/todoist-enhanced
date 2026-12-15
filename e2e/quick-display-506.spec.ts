import { expect, go, rows, test as demoTest } from './demo';
import type { Page } from '@playwright/test';

// A fixed Monday, so the demo's week does not depend on the day CI runs.
const test = demoTest.extend({
  page: async ({ page }, use) => {
    await page.clock.setFixedTime(new Date('2026-10-05T10:00:00Z'));
    await use(page);
  },
});

const groupBy = async (page: Page, option: string) => {
  await page.getByRole('button', { name: 'Display' }).click();
  await page.getByRole('button', { name: 'Grouping', exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await page.keyboard.press('Escape');
};

const quick = (page: Page) => page.locator('.screen.active .group.accent-quick');

test('#506 My week keeps its Quick group, first, when grouped by priority, and lists each task once', async ({ demo: page }) => {
  await go(page, '#/week');
  const ungrouped = await rows(page).count();
  await expect(quick(page)).toHaveCount(1);

  await groupBy(page, 'Priority');
  await expect(quick(page)).toHaveCount(1);
  await expect(page.locator('.screen.active .group').first()).toHaveClass(/accent-quick/);
  await expect(rows(page)).toHaveCount(ungrouped);

});

test('#506 the Display menu switches the Quick group on and off, on every page, as Settings does', async ({ demo: page }) => {
  await go(page, '#/week');
  await expect(quick(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Display' }).click();
  await page.getByRole('switch', { name: 'Quick tasks' }).click();
  await page.keyboard.press('Escape');
  await expect(quick(page)).toHaveCount(0);

  await go(page, '#/project/site');
  await expect(quick(page)).toHaveCount(0);
  await go(page, '#/settings');
  await expect(page.getByRole('switch', { name: 'Show the quick tasks group' })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('switch', { name: 'Show the quick tasks group' }).click();

  await go(page, '#/project/site');
  await expect(quick(page)).toHaveCount(1);
});

test('#506 the switch is not offered where there is no Quick group', async ({ demo: page }) => {
  await go(page, '#/upcoming');
  await page.getByRole('button', { name: 'Display' }).click();
  await expect(page.getByRole('switch', { name: 'Quick tasks' })).toHaveCount(0);
});
