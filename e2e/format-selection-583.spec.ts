import { test, expect, row } from './demo';

test('format selection in a task title and create a link', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Add task', exact: true }).first().click();
  const field = page.locator('.composer-name').first();
  await field.fill('Important');
  await field.selectText();
  const toolbar = page.getByRole('toolbar', { name: 'Formatting' });
  await expect(toolbar).toBeVisible();
  await toolbar.getByRole('button', { name: 'Bold', exact: true }).click();
  const rich = page.locator('.rich-composer-name .cm-content');
  await expect(rich.locator('.md-strong')).toHaveText('Important');
  await toolbar.getByRole('button', { name: 'Link', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Link' });
  await dialog.getByLabel('URL').fill('example.com');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(rich.locator('.md-link')).toHaveText('Important');
});

test('format a new comment and edit an existing comment', async ({ demo: page }) => {
  await row(page, 'Rebuild the home page').locator('.ttitle').click();
  const field = page.getByRole('textbox', { name: 'Comment', exact: true });
  await field.fill('First note'); await field.selectText();
  const toolbar = page.getByRole('toolbar', { name: 'Formatting' });
  await toolbar.getByRole('button', { name: 'Italic', exact: true }).click();
  await expect(field).toHaveValue('*First note*');
  await page.getByRole('button', { name: 'Send comment' }).click();
  const comment = page.locator('article.comment').last();
  await expect(comment.locator('em')).toHaveText('First note');
  await comment.hover(); await comment.getByRole('button', { name: 'Comment actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit comment' }).click();
  const edit = comment.getByRole('textbox');
  await edit.fill('Edited'); await edit.selectText();
  await toolbar.getByRole('button', { name: 'Code', exact: true }).click();
  await expect(edit).toHaveValue('`Edited`');
  await edit.press('Control+Enter');
  await expect(comment.locator('code')).toHaveText('Edited');
});

test('keyboard formatting toggles without treating formatted dates as shortcuts', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Add task', exact: true }).first().click();
  const field = page.locator('.composer-name').first();
  await field.fill('tomorrow'); await field.selectText(); await field.press('Control+b');
  const rich = page.locator('.rich-composer-name .cm-content');
  await expect(rich.locator('.md-strong')).toHaveText('tomorrow');
  await rich.press('Control+b'); await expect(rich.locator('.md-strong')).toHaveCount(0);
});

test('mobile toolbar fits the screen and quotes comments', async ({ demo: page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await row(page, 'Rebuild the home page').locator('.ttitle').click();
  const field = page.getByRole('textbox', { name: 'Comment', exact: true });
  await field.fill('A quoted sentence'); await field.selectText();
  const toolbar = page.getByRole('toolbar', { name: 'Formatting' });
  await expect(toolbar).toBeVisible();
  const box = (await toolbar.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(375);
  await toolbar.getByRole('button', { name: 'Quote', exact: true }).click();
  await expect(field).toHaveValue('> A quoted sentence');
});

test('formatting a selected title toggles cleanly and undo restores the previous edit', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Add task', exact: true }).first().click();
  const field = page.locator('.composer-name').first();
  await field.fill('Important');
  await field.selectText();
  await field.press('Control+b');
  const rich = page.locator('.rich-composer-name .cm-content');
  await expect(rich.locator('.md-strong')).toHaveText('Important');
  await rich.press('Control+a');
  await rich.press('Control+b');
  await expect(rich.locator('.md-strong')).toHaveCount(0);
  await rich.press('Control+z');
  await expect(rich.locator('.md-strong')).toHaveText('Important');
});
