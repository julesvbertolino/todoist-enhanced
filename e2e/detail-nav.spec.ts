import { test, expect, go, rows } from './demo';

test('#104 ▲ ▼ and J / K walk the list from the task panel, and Esc lands on the last one', async ({ demo: page }) => {
  await go(page, '#/inbox');
  const titles = await rows(page).locator('.ttitle').allInnerTexts();
  await rows(page).first().locator('.ttitle').click();
  const shown = page.locator('.detail-headline textarea');
  await expect(shown).toHaveValue(titles[0]);

  await expect(page.getByRole('button', { name: 'Previous task' })).toBeDisabled();
  await page.getByRole('button', { name: 'Next task' }).click();
  await expect(shown).toHaveValue(titles[1]);
  await page.keyboard.press('j');
  await expect(shown).toHaveValue(titles[2]);
  await page.keyboard.press('ArrowUp');
  await expect(shown).toHaveValue(titles[1]);

  // Typing in the description keeps its arrows.
  await page.locator('.descview').click();
  await expect(page.locator('.descedit .cm-content')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(shown).toHaveValue(titles[1]);
  await page.keyboard.press('Escape');

  await page.keyboard.press('Escape');
  await expect(page.locator('.detail-top')).toHaveCount(0);
  await expect(rows(page).nth(1)).toBeFocused();
});
