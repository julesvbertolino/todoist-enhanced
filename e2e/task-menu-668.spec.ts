import { test, expect } from './demo';

test.describe('task menu (#668)', () => {
  test('the "…" button and the right-click list the same actions', async ({ demo }) => {
    const row = demo.locator('[data-task-id]').first();
    const entries = async () => (await demo.locator('.rowmenu[role="menu"]').first().locator('.opt, .task-quick-label').allInnerTexts())
      .map((text) => text.replace(/\s+/g, ' ').trim());

    await row.hover();
    await row.locator('.row-more').click();
    const fromButton = await entries();
    expect(fromButton.length).toBeGreaterThan(8);
    expect(fromButton.join('|')).toMatch(/Priorit/i);
    await demo.keyboard.press('Escape');

    await row.click({ button: 'right' });
    const fromContext = await entries();
    expect(fromButton).toEqual(fromContext);
  });

  test('a sub-menu opened from "…" has a way back, and the menu fits a short window', async ({ demo }) => {
    await demo.setViewportSize({ width: 1100, height: 420 });
    const row = demo.locator('[data-task-id]').first();
    await row.hover();
    await row.locator('.row-more').click();
    const menu = demo.locator('.rowmenu[role="menu"]').first();
    const box = await menu.boundingBox();
    expect(box && box.y >= 0 && box.y + box.height <= 420).toBe(true);
    await menu.getByRole('button', { name: /Deadline/i }).click();
    await demo.locator('.task-menu-back').click();
    await expect(demo.locator('.rowmenu[role="menu"]').first().getByRole('button', { name: /Deadline/i })).toBeVisible();
  });
});
