import { test, expect, go } from './demo';

const sidebar = (page: import('@playwright/test').Page) => page.locator('.sidebar:not(.pvscale .sidebar)');
const entries = (page: import('@playwright/test').Page) =>
  sidebar(page).locator('nav .navitem .label').allTextContents();

test.describe('the sidebar (v2)', () => {
  test('lists Dashboard and Logbook, and each opens its own page', async ({ demo: page }) => {
    await expect(sidebar(page).getByRole('button', { name: 'Dashboard' })).toBeVisible();
    await sidebar(page).getByRole('button', { name: 'Journal' }).click();
    await expect(page).toHaveURL(/#\/insights\/logbook/);
    await expect(sidebar(page).getByRole('button', { name: 'Journal' })).toHaveAttribute('aria-current', 'page');
    await expect(sidebar(page).getByRole('button', { name: 'Dashboard' })).not.toHaveAttribute('aria-current', 'page');
    await sidebar(page).getByRole('button', { name: 'Dashboard' }).click();
    await expect(sidebar(page).getByRole('button', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
  });

  test('keeps the account, the bell and Add task in one capsule at the foot', async ({ demo: page }) => {
    const capsule = sidebar(page).locator('.side-capsule');
    await expect(capsule.locator('.profile')).toBeVisible();
    await expect(capsule.locator('.profile .karma')).toHaveAttribute('title', / · /);
    const top = async () => (await capsule.boundingBox())!.y;
    // Notifications open over the capsule, inside the window, even a short one.
    for (const height of [720, 480]) {
      await page.setViewportSize({ width: 1200, height });
      await capsule.getByRole('button', { name: 'Notifications' }).click();
      const box = (await page.getByRole('dialog', { name: 'Notifications' }).locator('.sheet').boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(await top());
      await page.keyboard.press('Escape');
      await expect(capsule.getByRole('button', { name: 'Notifications' })).toBeFocused();
      await capsule.locator('.profile').click();
      const menu = (await capsule.locator('.menu').boundingBox())!;
      expect(menu.y).toBeGreaterThanOrEqual(0);
      expect(menu.y + menu.height).toBeLessThanOrEqual(await top());
      await page.keyboard.press('Escape');
    }
    await capsule.getByRole('button', { name: 'Add task' }).click();
    await expect(page.getByRole('dialog', { name: 'Add task' })).toBeVisible();
  });

  test('a long name never pushes the bell or Add task out of the capsule', async ({ demo: page }) => {
    const capsule = sidebar(page).locator('.side-capsule');
    await page.getByRole('separator', { name: 'Resize sidebar' }).focus();
    await page.keyboard.press('Home');
    await capsule.locator('.idname strong').evaluate((name) => { name.textContent = 'Alexandrine-Christine-Éléonore'; });
    const edge = (await capsule.boundingBox())!;
    const add = (await capsule.getByRole('button', { name: 'Add task' }).boundingBox())!;
    expect(add.x + add.width).toBeLessThanOrEqual(edge.x + edge.width);
    expect(await capsule.locator('.idname strong').evaluate((n) => n.scrollWidth > n.clientWidth)).toBe(true);
  });

  test('the grip on the edge folds on a press and resizes on a drag, never both', async ({ demo: page }) => {
    const grip = sidebar(page).getByRole('button', { name: 'Collapse sidebar' });
    const edge = page.getByRole('separator', { name: 'Resize sidebar' });
    await expect(grip).toHaveCSS('opacity', '0');
    await page.mouse.move(120, 300);
    await expect(grip).toHaveCSS('opacity', '1');
    const box = (await grip.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y, { steps: 6 });
    await page.mouse.up();
    await expect(edge).toHaveAttribute('aria-valuenow', '308');
    await expect(sidebar(page)).toBeVisible();
    // The keyboard reaches it, and the press after a drag is a press again.
    await grip.focus();
    await page.keyboard.press('Enter');
    await expect(sidebar(page)).toBeHidden();
  });

  test('without the search field nothing is left above the list', async ({ demo: page }) => {
    await go(page, '#/settings');
    await page.getByRole('switch', { name: 'Search bar' }).click();
    await expect(sidebar(page).locator('.side-top')).toHaveCount(0);
    const [box, first] = [(await sidebar(page).boundingBox())!, (await sidebar(page).locator('.navitem').first().boundingBox())!];
    expect(first.y - box.y).toBeLessThanOrEqual(28);
  });

  test('an entry unticked in Settings leaves the sidebar, and its page stays in search', async ({ demo: page }) => {
    await go(page, '#/settings');
    await page.locator('.navedit-label', { hasText: 'Review' }).click();
    expect(await entries(page)).not.toContain('Review');
    await page.keyboard.press('Meta+k');
    await page.keyboard.type('Review');
    await expect(page.getByRole('dialog').getByText('Review').first()).toBeVisible();
  });

  test('the order is the one you drag', async ({ demo: page }) => {
    await go(page, '#/settings');
    const grip = page.getByRole('button', { name: 'Move Tags' });
    await grip.focus();
    // The keyboard sensor picks the row up a frame after the key, and each arrow is one step.
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('ArrowUp');
      await page.waitForTimeout(150);
    }
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    const names = await entries(page);
    expect(names.indexOf('Tags')).toBeLessThan(names.indexOf('Review'));
  });

  test('counts and the search field can be switched off', async ({ demo: page }) => {
    await go(page, '#/settings');
    await page.getByRole('switch', { name: 'Task counts' }).click();
    await expect(sidebar(page).locator('.navitem .count')).toHaveCount(0);
    await page.getByRole('switch', { name: 'Search bar' }).click();
    await expect(sidebar(page).locator('.searchbtn')).toHaveCount(0);
  });

  test('folds away and comes back, and is out of the tab order while away', async ({ demo: page }) => {
    await sidebar(page).getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(sidebar(page)).toBeHidden();
    await expect(sidebar(page)).toHaveAttribute('inert', '');
    // The page now starts at the frame's edge.
    await expect.poll(() => page.locator('.workspace').evaluate((n) => n.getBoundingClientRect().left)).toBe(12);
    await page.getByRole('button', { name: 'Show sidebar' }).click();
    await expect(sidebar(page)).toBeVisible();
    await expect(sidebar(page)).not.toHaveAttribute('inert', '');
  });

  test('counts, the ⋯, group carets and folder carets end on one line', async ({ demo: page }) => {
    const right = (selector: string) => sidebar(page).locator(selector).first()
      .evaluate((n) => Math.round(n.getBoundingClientRect().right));
    const column = await right('.navitem .count');
    expect(await right('.navend')).toBe(column);
    expect(await right('.navmore')).toBe(column);
    expect(await right('.side-disclose')).toBe(column);
    expect(await right('.navitem .disclose')).toBe(column);
  });
});
