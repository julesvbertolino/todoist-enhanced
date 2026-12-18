import { test, expect, row } from './demo';

test('task title renders formatting while editing and undoes formatting', async ({ demo: page }) => {
  await row(page, 'Rebuild the home page').locator('.ttitle').click();
  const field = page.locator('.detail-content .titlefield');
  await field.click();
  await field.selectText();
  await field.press('Control+b');
  const rich = page.locator('.detail-content .mdedit.title .cm-content');
  await expect(rich).toBeVisible();
  await expect(rich.locator('.md-strong')).toHaveText('Rebuild the home page');
  await rich.press('Control+z');
  await expect(rich.locator('.md-strong')).toHaveCount(0);
  await expect(rich).toContainText('Rebuild the home page');
});

test('a formatted title toggles on selection and can be saved', async ({ demo: page }) => {
  await row(page, 'Rebuild the home page').locator('.ttitle').click();
  const field = page.locator('.detail-content .titlefield');
  await field.fill('Important'); await field.selectText(); await field.press('Control+b');
  const rich = page.locator('.detail-content .mdedit.title .cm-content');
  await expect(rich.locator('.md-strong')).toHaveText('Important');
  await rich.press('Control+a'); await rich.press('Control+b');
  await expect(rich.locator('.md-strong')).toHaveCount(0);
  await rich.press('Control+z');
  await expect(rich.locator('.md-strong')).toHaveText('Important');
  await rich.press('Enter');
  await expect(page.locator('.detail-content .titleview strong')).toHaveText('Important');
});

test('an existing formatted title stays single-line with Shift Enter', async ({ demo: page }) => {
  const target = row(page, 'Rebuild the home page');
  const id = await target.getAttribute('data-task-id');
  await page.evaluate((taskId) => {
    const store = (window as unknown as { __store: { getState(): { snapshot: { items: Record<string, { content: string }> } }; setState(patch: object): void } }).__store;
    const state = store.getState();
    store.setState({ snapshot: { ...state.snapshot, items: { ...state.snapshot.items, [taskId!]: { ...state.snapshot.items[taskId!], content: '**Rebuild** the home page' } } } });
  }, id);
  await page.locator(`[data-task-id="${id}"] .ttitle`).first().click();
  await page.locator('.detail-content .titleview').click();
  const rich = page.locator('.detail-content .mdedit.title .cm-content');
  await expect(rich.locator('.md-strong')).toHaveText('Rebuild');
  await rich.press('Shift+Enter');
  await expect(rich.locator('.cm-line')).toHaveCount(1);
  await rich.press('Escape');
});

test('a formatted title in the composer still offers project suggestions', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Add task', exact: true }).first().click();
  const plain = page.locator('.composer-name').first();
  await plain.fill('Important'); await plain.selectText(); await plain.press('Control+b');
  const rich = page.locator('.rich-composer-name .cm-content');
  await expect(rich.locator('.md-strong')).toHaveText('Important');
  await rich.press('End'); await rich.press('ArrowRight'); await rich.press('Space'); await rich.pressSequentially('#Web');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.getByRole('option', { name: /Website/ }).first().click();
  await expect(rich).toContainText('#Website');
  await rich.pressSequentially(' hello');
  await expect(rich).toContainText('#Website hello');
});

test('a formatted title in an open task still offers tags', async ({ demo: page }) => {
  await row(page, 'Rebuild the home page').locator('.ttitle').click();
  const plain = page.locator('.detail-content .titlefield');
  await plain.click(); await plain.selectText(); await plain.press('Control+b');
  const rich = page.locator('.detail-content .mdedit.title .cm-content');
  await expect(rich.locator('.md-strong')).toBeVisible();
  await rich.press('End'); await rich.press('ArrowRight'); await rich.press('Space'); await rich.pressSequentially('@quick');
  await expect(page.getByRole('listbox')).toBeVisible();
  await expect(page.getByRole('option', { name: /quick/ }).first()).toBeVisible();
  await expect(rich.locator('.nmark.label')).toContainText('@quick');
  await expect(rich.locator('.nmark.label')).not.toHaveCSS('color', 'rgba(0, 0, 0, 0)');
});

test('undoing the first formatting change keeps the latest title text', async ({ demo: page }) => {
  await row(page, 'Rebuild the home page').locator('.ttitle').click();
  const plain = page.locator('.detail-content .titlefield');
  await plain.fill('New title'); await plain.selectText(); await plain.press('Control+b');
  const rich = page.locator('.detail-content .mdedit.title .cm-content');
  await expect(rich.locator('.md-strong')).toHaveText('New title');
  await rich.press('Control+z');
  await expect(rich).toHaveText('New title');
  await expect(rich.locator('.md-strong')).toHaveCount(0);
});

test('title formatting toolbar only offers inline commands and bold is visibly distinct', async ({ demo: page }) => {
  await row(page, 'Rebuild the home page').locator('.ttitle').click();
  const plain = page.locator('.detail-content .titlefield');
  await plain.fill('Important normal'); await plain.selectText(); await plain.press('Control+b');
  const rich = page.locator('.detail-content .mdedit.title .cm-content');
  await expect(rich.locator('.md-strong')).toHaveText('Important normal');
  await rich.press('Control+a');
  const toolbar = page.getByRole('toolbar', { name: 'Formatting' });
  await expect(toolbar.getByRole('button', { name: 'Bold', exact: true })).toBeVisible();
  await expect(toolbar.getByRole('button', { name: 'Heading', exact: true })).toHaveCount(0);
  await expect(toolbar.getByRole('button', { name: 'Subheading', exact: true })).toHaveCount(0);
  expect(Number(await rich.locator('.md-strong').evaluate(el => getComputedStyle(el).fontWeight))).toBeGreaterThan(Number(await rich.evaluate(el => getComputedStyle(el).fontWeight)));
});

test('a link in a title has the same colour while editing and after saving', async ({ demo: page }) => {
  await row(page, 'Rebuild the home page').locator('.ttitle').click();
  const plain = page.locator('.detail-content .titlefield');
  await plain.fill('Important'); await plain.selectText(); await plain.press('Control+b');
  const rich = page.locator('.detail-content .mdedit.title .cm-content');
  await expect(rich.locator('.md-strong')).toBeVisible();
  await rich.press('Control+a'); await rich.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Link' });
  await dialog.getByLabel('URL').fill('https://example.com');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  const link = rich.locator('.md-link');
  await expect(link).toBeVisible();
  const editing = await link.evaluate(el => getComputedStyle(el).color);
  await rich.press('Enter');
  const saved = page.locator('.detail-content .titleview a');
  await expect(saved).toBeVisible();
  expect(editing).toBe(await saved.evaluate(el => getComputedStyle(el).color));
});
