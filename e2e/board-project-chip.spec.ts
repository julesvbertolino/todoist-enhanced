import { test, expect, go } from './demo';

// A project name too long for a board card is cut with an ellipsis inside the
// card; it never pushes past the card's right edge (Upcoming, Table of columns).
for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`board card: a long project name stays inside the card at ${viewport.width}px`, async ({ demo: page }) => {
    await page.setViewportSize(viewport);
    await go(page, '#/upcoming');
    await page.getByRole('button', { name: 'Display' }).click();
    await page.getByRole('button', { name: 'Board', exact: true }).first().click();
    await page.keyboard.press('Escape');

    const chip = page.locator('.screen.active .board .col .task .meta .proj').first();
    await expect(chip).toBeVisible();
    // Stand in for a long "Folder / Project" name without touching the data.
    await chip.locator('.project-section-name').evaluate((el) => {
      el.textContent = 'Personnel / Productivity system with a much longer name than any card can hold';
    });

    const { chipRight, cardRight, clipped } = await chip.evaluate((el) => {
      const card = el.closest('.task')!.getBoundingClientRect();
      const name = el.querySelector('.project-section-name') as HTMLElement;
      return { chipRight: el.getBoundingClientRect().right, cardRight: card.right, clipped: name.scrollWidth > name.clientWidth };
    });
    expect(chipRight).toBeLessThanOrEqual(cardRight);
    expect(clipped).toBe(true);
  });
}
