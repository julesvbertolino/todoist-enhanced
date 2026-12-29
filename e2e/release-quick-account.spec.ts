import { readFileSync } from 'node:fs';
import { test, expect, go } from './demo';
const { version: VERSION } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('account menu offers hidden pages and supports keyboard navigation', async ({ demo: page }) => {
  const profile = page.locator('.sidebar:not(.sidebar-sheet) .profile');
  await profile.click();
  const menu = page.locator('.sidebar:not(.sidebar-sheet) .side-capsule .menu');
  await expect(menu.getByRole('button', { name: 'Journal' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Dashboard' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Review' })).toBeVisible();
  await expect(menu.getByRole('button', { name: /What.s new/ })).toContainText(VERSION.replace(/\.0$/, ''));
  await expect(menu.getByRole('button', { name: 'Set a status' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('button', { name: 'Settings' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('button', { name: 'Journal' })).toBeFocused();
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

for (const [background, theme] of [['plain', 'light'], ['colored', 'light'], ['colored', 'dark']] as const) {
  test(`account menu keeps Disconnect readable and feedback centred (${background}, ${theme})`, async ({ demo: page }) => {
    await page.evaluate(([b, t]) => {
      document.documentElement.dataset.background = b;
      document.documentElement.dataset.theme = t;
    }, [background, theme]);
    await page.locator('.sidebar:not(.sidebar-sheet) .profile').click();
    const menu = page.locator('.sidebar:not(.sidebar-sheet) .side-capsule .menu');
    const feedback = menu.getByRole('button', { name: 'Report a bug or feedback' });
    const [row, icon] = await Promise.all([feedback.boundingBox(), feedback.locator('.ic').boundingBox()]);
    expect(Math.abs((icon!.y + icon!.height / 2) - (row!.y + row!.height / 2))).toBeLessThan(1);
    // The sign-out text must not take the menu's own background colour.
    const [ink, paper] = await Promise.all([
      menu.locator('button.danger').evaluate((el) => getComputedStyle(el).color),
      menu.evaluate((el) => getComputedStyle(el).backgroundColor),
    ]);
    await expect(menu.locator('button.danger')).toBeVisible();
    expect(ink).not.toBe(paper);
    if (theme === 'light') expect(ink).not.toBe('rgb(255, 255, 255)');
  });
}
