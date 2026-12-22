import { test, expect } from '@playwright/test';
import { chooseLanguage } from './demo';

test('sign-in keeps privacy, language and all entry routes available', async ({ page }) => {
  await page.goto('/');
  await chooseLanguage(page, 'Français');
  await expect(page.getByRole('button', { name: /Todoist/ }).first()).toBeVisible();
  await expect(page.locator('.connect-demo')).toBeVisible();
  await page.locator('.connect-token summary').click();
  await expect(page.locator('#token')).toBeVisible();
  await page.locator('.connect-privacy-disclosure summary').click();
  await expect(page.locator('.connect-privacy-disclosure').getByRole('button')).toBeVisible();
  await page.locator('.connect-privacy-disclosure').getByRole('button').click();
  await expect(page.locator('.connect-privacy-sheet')).toBeVisible();
});

test('illustrated setup choices respond to keyboard and persist when revisiting', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore with demo data' }).click();
  await page.locator('.setup').getByRole('button', { name: 'Continue' }).click();
  const track = page.locator('.setup .illustrated-track').first();
  const radios = track.getByRole('radio');
  await expect(radios).toHaveCount(2);
  await radios.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(radios.nth(1)).toHaveAttribute('aria-checked', 'true');
  await page.locator('.setup').getByRole('button', { name: 'Continue' }).click();
  await page.locator('.setup').getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('.setup .illustrated-track').first().getByRole('radio').nth(1)).toHaveAttribute('aria-checked', 'true');
});
