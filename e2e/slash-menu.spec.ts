import { test, expect, go, row } from './demo';

test('slash menu filters and formats in the composer, without appearing in URLs', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Add task', exact: true }).first().click();
  const editor = page.locator('.descedit.composer .cm-content');
  await editor.click();
  await page.keyboard.type('/list');
  await expect(page.getByRole('option', { name: /Bulleted list/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.type('First item');
  await expect(editor).toContainText('First item');
  await expect(editor.locator('.md-bullet')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('https://example.com');
  await expect(page.locator('.md-slash')).toHaveCount(0);
});

test('slash menu in an open task respects Escape and the link dialog', async ({ demo: page }) => {
  await go(page, '#/week');
  await row(page, 'Send this month’s invoice').locator('.ttitle').click();
  await page.locator('.descview').click();
  const editor = page.locator('.descedit.detail .cm-content');
  await page.keyboard.type('/');
  await expect(page.locator('.md-slash')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.md-slash')).toHaveCount(0);
  await expect(editor).toContainText('/');
  await expect(editor).toBeFocused();
  await page.keyboard.press('Backspace');
  await page.keyboard.type('/link');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Link' })).toBeVisible();
});

test('slash after existing words offers formats and starts a block on a new line', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Add task', exact: true }).first().click();
  const editor = page.locator('.descedit.composer .cm-content');
  await editor.click();
  await page.keyboard.type('Meeting notes /list');
  await expect(page.getByRole('option', { name: /Bulleted list/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.type('First item');
  await expect(editor.locator('.md-bullet')).toContainText('First item');
});

test('keyboard selection scrolls into view and offers the requested command order', async ({ demo: page }) => {
  await page.setViewportSize({ width: 390, height: 550 });
  await page.getByRole('button', { name: 'Add task', exact: true }).first().click();
  await page.locator('.descedit.composer .cm-content').click();
  await page.keyboard.type('/');
  const menu = page.locator('.md-slash');
  await expect(menu).toBeVisible();
  const labels = await menu.getByRole('option').allTextContents();
  expect(labels.map((label) => label.trim().split('\n')[0])).toHaveLength(8);
  expect(labels.join(' ')).not.toMatch(/Bold|Italic/);
  expect(labels.findIndex((label) => label.includes('Checklist'))).toBeLessThan(labels.findIndex((label) => label.includes('Bulleted list')));
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown');
  const selected = menu.locator('[aria-selected="true"]');
  await expect(selected).toContainText('Numbered list');
  await expect.poll(async () => selected.evaluate((el) => {
    const item = el.getBoundingClientRect(); const parent = el.parentElement!.getBoundingClientRect();
    return item.top >= parent.top && item.bottom <= parent.bottom;
  })).toBe(true);
});

test('slash commands work after bold and code formatting without leaving markers', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Add task', exact: true }).first().click();
  const editor = page.locator('.descedit.composer .cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('/check');
  await expect(page.getByRole('option', { name: /Checklist/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.type('A task');
  await expect(editor.locator('.md-task')).toContainText('A task');
  await expect(editor.locator('.md-strong')).toHaveCount(0);
});

test('slash opens inside an empty code span', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Add task', exact: true }).first().click();
  const editor = page.locator('.descedit.composer .cm-content');
  await editor.click();
  await page.keyboard.type('/code');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  await expect(page.locator('.md-slash')).toBeVisible();
  await page.keyboard.type('check');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Task');
  await expect(editor.locator('.md-task')).toContainText('Task');
});

test('a new heading closes the bold text on the previous line', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Add task', exact: true }).first().click();
  const editor = page.locator('.descedit.composer .cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('Previous words/heading');
  await page.keyboard.press('Enter');
  await page.keyboard.type('New title');
  await expect(editor.locator('.md-strong')).toHaveText('Previous words');
  await expect(editor.locator('.md-heading')).toContainText('New title');
  await expect(editor.locator('.md-heading .md-strong')).toHaveCount(0);
});

test('slash formatting is available when adding and editing a comment', async ({ demo: page }) => {
  await go(page, '#/inbox');
  await page.locator('.screen.active [data-task-id] .ttitle').first().click();
  const dialog = page.getByRole('dialog', { name: 'Task', exact: true });
  const comment = dialog.getByPlaceholder('Comment');
  await comment.fill('/');
  await expect(page.locator('.md-slash')).toBeVisible();
  await expect(page.locator('.md-slash [role=option]')).toHaveCount(7);
  await page.keyboard.press('Enter');
  await expect(comment).toHaveValue('### ');
  await comment.fill('### Test heading');
  await dialog.getByRole('button', { name: 'Send' }).click();
  const posted = dialog.locator('article.comment').last();
  await expect(posted.locator('.md h5')).toHaveText('Test heading');
  await posted.hover(); await posted.getByRole('button', { name: 'Comment actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit comment' }).click();
  const edit = posted.getByRole('textbox');
  await edit.fill('/'); await expect(page.locator('.md-slash')).toBeVisible();
  await page.keyboard.press('Enter'); await expect(edit).toHaveValue('### ');
});
