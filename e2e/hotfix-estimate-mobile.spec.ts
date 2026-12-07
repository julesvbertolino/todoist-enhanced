import { test, expect, rows } from './demo';

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

test('mobile touch chooses and removes a duration from a task', async ({ demo: page }) => {
  await rows(page).first().locator('.ttitle').tap();
  const face = page.locator('[data-prop="estimate"] .fselect-face');
  await face.tap();
  let panel = page.locator('.durationpanel');
  await panel.getByRole('button', { name: '15 min', exact: true }).tap();
  await expect(face).toContainText('15 min');
  await face.tap();
  panel = page.locator('.durationpanel');
  await panel.locator('.estchip.clear').tap();
  await expect(face).not.toContainText('15 min');
});
