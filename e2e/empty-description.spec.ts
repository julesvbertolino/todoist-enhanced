import { test, expect, go, rows } from './demo';

test('empty description caret aligns with the placeholder and typed text', async ({ demo: page }) => {
  await go(page, '#/inbox');
  await rows(page).first().locator('.ttitle').click();
  await page.locator('.descview').click();
  await page.locator('.descedit .cm-content').fill('');
  await page.locator('.titleactions .primary').click();
  const placeholder = page.locator('.descview.placeholder');
  await expect(placeholder).toBeVisible();
  await placeholder.click();
  const editor = page.locator('.descedit .cm-content');
  await expect(editor).toBeFocused();
  const geometry = await editor.evaluate(el => {
    const line = el.querySelector('.cm-line')!.getBoundingClientRect();
    const hint = el.querySelector('.cm-placeholder')!.getBoundingClientRect();
    const cursor = el.closest('.cm-editor')!.querySelector('.cm-cursor')!.getBoundingClientRect();
    return { line: { x: line.x, height: line.height }, hint: { x: hint.x }, cursor: { x: cursor.x, height: cursor.height } };
  });
  expect(Math.abs(geometry.cursor.x - geometry.hint.x)).toBeLessThan(2);
  expect(geometry.cursor.height).toBeGreaterThan(15);
  expect(geometry.line.height).toBeGreaterThan(20);
  await page.keyboard.type('Hello');
  await expect(editor).toHaveText('Hello');
});
