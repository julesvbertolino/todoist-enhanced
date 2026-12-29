import { test, expect, go } from './demo';

test('project icon picker marks the icons shared with Todoist', async ({ demo: page }) => {
  await go(page, '#/project/site');
  await page.getByRole('button', { name: 'Change the icon' }).click();
  const picker = page.getByRole('dialog', { name: 'Icon' });
  await expect(picker.locator('.todoist-icon-dot')).toHaveCount(50);
  await expect(picker.getByText('Also in Todoist', { exact: true })).toBeVisible();
  await picker.getByRole('textbox').fill('star');
  await expect(picker.locator('.iconpickeroption:not(.clear)').first()).toBeVisible();
});
