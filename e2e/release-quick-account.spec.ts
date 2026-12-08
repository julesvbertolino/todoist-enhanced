import { test, expect, go } from './demo';

test('account menu offers hidden pages and supports keyboard navigation', async ({ demo: page }) => {
  const profile = page.locator('.sidebar:not(.sidebar-sheet) .profile');
  await profile.click();
  const menu = page.locator('.sidebar:not(.sidebar-sheet) .side-top .menu');
  await expect(menu.getByRole('button', { name: 'Logbook' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Dashboard' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Review' })).toBeVisible();
  await expect(menu.getByRole('button', { name: /What.s new/ })).toContainText('2.47.0');
  await expect(menu.getByRole('button', { name: 'Settings' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('button', { name: 'Logbook' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(profile).toBeFocused();
});

test('quick limit accepts a new value and rejects an invalid one', async ({ demo: page }) => {
  await go(page, '#/settings');
  const input = page.getByRole('textbox', { name: 'Quick task limit (minutes)' });
  await input.fill('15');
  await input.blur();
  await expect(input).toHaveValue('15');
  await input.fill('0');
  await input.blur();
  await expect(page.getByRole('alert').filter({ hasText: 'whole number' })).toBeVisible();
  // The wrong entry stays where it can be corrected (#614); the saved limit is still 15.
  await expect(input).toHaveValue('0');
});
