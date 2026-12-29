import { test, expect, rows } from './demo';

test('direct access to reminders only offers one way back', async ({ demo: page }) => {
  await rows(page).first().click({ button: 'right' });
  await page.getByRole('button', { name: 'Reminders', exact: true }).click();
  const menu = page.locator('.schedulemenu');
  await expect(menu.locator('.task-menu-back:visible, .datepicker-back:visible')).toHaveCount(1);
  await menu.locator('.task-menu-back').click();
  await expect(page.getByRole('button', { name: 'Reminders', exact: true })).toBeVisible();
});

test('add, edit, remove and restore a reminder from a task without a date', async ({ demo: page }) => {
  await page.keyboard.press('q');
  const composer = page.locator('.composerbox');
  await composer.locator('textarea').first().fill('Check reminder details');
  await composer.getByRole('button', { name: 'Add task', exact: true }).click();
  await page.getByText('Check reminder details', { exact: true }).first().click();
  const side = page.locator('.task-reminders');
  await side.getByRole('button', { name: 'Reminders' }).click();
  const editor = page.locator('.reminder-editor');
  await expect(editor.getByRole('button', { name: 'Date and time', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await editor.getByRole('button', { name: 'Before task' }).click();
  await expect(editor).toContainText('Add a date and time to the task first');
  await editor.getByRole('button', { name: 'Date and time', exact: true }).click();
  await editor.getByRole('textbox').fill('tomorrow at 9am');
  await editor.getByRole('button', { name: 'Add reminder' }).click();
  await side.getByText(/Tomorrow/).click();
  await editor.getByRole('switch').click();
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect(side.getByText('Urgent')).toBeVisible();
  await side.getByRole('button', { name: 'Delete reminder' }).click();
  await expect(side.locator('.task-reminder')).toHaveCount(0);
  await side.getByRole('button', { name: 'Undo' }).click();
  await expect(side.locator('.task-reminder')).toHaveCount(1);
  await expect(side.getByText('Urgent')).toBeVisible();
});

test('empty task properties, hover shortcut and stable reminder tabs', async ({ demo: page }) => {
  await page.setViewportSize({ width: 1200, height: 700 });
  await page.keyboard.press('q');
  const composer = page.locator('.composerbox');
  await composer.locator('textarea').first().fill('ChatGPT');
  await composer.getByRole('button', { name: 'Add task', exact: true }).click();
  await page.getByText('ChatGPT', { exact: true }).first().click();
  const side = page.locator('.detail-side');
  for (const prop of ['start', 'deadline', 'estimate']) {
    await expect(side.locator('[data-prop="' + prop + '"] .fselect-face')).toHaveText('');
    await expect(side.locator('[data-prop="' + prop + '"] .proplabel')).toBeVisible();
  }
  await side.locator('[data-prop="deadline"] button').hover();
  await expect(page.getByRole('tooltip')).toContainText('Add a deadline');
  await expect(page.getByRole('tooltip').locator('kbd')).toHaveText('D');
  await side.locator('.reminder-heading').click();
  const popup = page.locator('.reminder-popup');
  const before = popup.getByRole('button', { name: 'Before task', exact: true });
  await expect(before).toBeVisible();
  const start = await before.boundingBox();
  await before.click();
  await expect(popup).toContainText('Add a date and time');
  await expect.poll(async () => (await before.boundingBox())?.y).toBe(start?.y);
});
