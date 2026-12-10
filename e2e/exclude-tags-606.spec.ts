import { test, expect, go } from './demo';

test('one Tags filter combines inclusion and exclusion and clears both', async ({ demo }) => {
  await go(demo, '#/upcoming');
  await demo.getByRole('button', { name: /^Display/ }).click();
  await demo.getByRole('button', { name: /^Tags:/ }).click();
  const menu = demo.getByRole('dialog', { name: 'Tags', exact: true });
  await menu.getByLabel('quick', { exact: true }).check();
  await menu.getByRole('button', { name: /^Exclude/ }).click();
  await menu.getByLabel('waiting', { exact: true }).check();
  await expect(menu.getByRole('button', { name: /^Include/ })).toContainText('1');
  await expect(menu.getByRole('button', { name: /^Exclude/ })).toContainText('1');
  await menu.getByRole('button', { name: /^Include/ }).click();
  await menu.getByLabel('waiting', { exact: true }).check();
  await menu.getByRole('button', { name: /^Exclude/ }).click();
  await expect(menu.getByLabel('waiting', { exact: true })).not.toBeChecked();
  await menu.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(demo.getByRole('button', { name: /^Tags: Any tag/ })).toBeVisible();
});

test('keyboard can switch modes, select a tag, and return focus', async ({ demo }) => {
  await go(demo, '#/upcoming');
  await demo.getByRole('button', { name: /^Display/ }).click();
  const trigger = demo.getByRole('button', { name: /^Tags:/ });
  await trigger.focus();
  await demo.keyboard.press('Enter');
  const menu = demo.getByRole('dialog', { name: 'Tags', exact: true });
  await menu.getByRole('button', { name: /^Exclude/ }).focus();
  await demo.keyboard.press('Space');
  await menu.getByLabel('quick', { exact: true }).focus();
  await demo.keyboard.press('Space');
  await expect(menu.getByLabel('quick', { exact: true })).toBeChecked();
  await demo.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toContainText('Exclude: quick');
});
