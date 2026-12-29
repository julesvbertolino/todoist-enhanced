import { test, expect } from '@playwright/test';
import { chooseLanguage } from './demo';

test.use({ serviceWorkers: 'allow' });

test('switches languages and restores French after an offline restart', async ({ page, context }) => {
  test.skip(process.env.PLAYWRIGHT_DEV === '1', 'Requires the production service worker');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  const chosen = page.locator('.signin-lang .fselect-face');
  await chooseLanguage(page, 'Français');
  await expect(chosen).toContainText('Français');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await page.reload();
  await expect(chosen).toContainText('Français');
  // Offline, a language that was never opened still comes from the app's cache.
  await chooseLanguage(page, 'Italiano');
  await expect(page.locator('html')).toHaveAttribute('lang', 'it');
  await page.getByRole('button', { name: 'Lingua' }).click();
  await page.getByRole('option', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: 'Explore with demo data' })).toBeVisible();
});
