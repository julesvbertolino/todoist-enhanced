import { test, expect, go } from './demo';

test('changed display settings get a dot and reset removes it', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Display', exact: true }).click();
  const panel = page.locator('.displaypanel');
  await expect(panel.getByRole('button', { name: 'Reset all' })).toHaveCount(0);
  await panel.getByRole('button', { name: /^Priority:/ }).click();
  await page.getByRole('checkbox', { name: 'P1', exact: true }).click();
  await expect(panel.locator('.multiselect').filter({ has: page.getByRole('button', { name: /^Priority:/ }) }).locator('.display-changed')).toBeVisible();
  const dot = panel.locator('.multiselect').filter({ has: page.getByRole('button', { name: /^Priority:/ }) }).locator('.display-changed');
  expect(await dot.evaluate(el => getComputedStyle(el).width)).toBe('7px');
  await panel.getByRole('button', { name: 'Reset all' }).click();
  await expect(panel.locator('.display-changed')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Reset all' })).toHaveCount(0);
  await panel.getByRole('switch', { name: 'Full-width' }).click();
  await expect(panel.getByRole('button', { name: 'Reset all' })).toBeVisible();
  await panel.getByRole('button', { name: 'Reset all' }).click();
  await expect(panel.getByRole('switch', { name: 'Full-width' })).toHaveAttribute('aria-checked', 'false');
});

test('reset appears for a different view mode and restores the default', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Display', exact: true }).click();
  const panel = page.locator('.displaypanel');
  await expect(panel.getByRole('button', { name: 'Reset all' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Board', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Reset all' })).toBeVisible();
  await panel.getByRole('button', { name: 'Reset all' }).click();
  await expect(panel.getByRole('button', { name: 'List', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.getByRole('button', { name: 'Reset all' })).toHaveCount(0);
});

test('settings accent and insights button keep their shared controls', async ({ demo: page }) => {
  await expect(page.locator('.screen.active .insights-control svg')).toBeVisible();
  await go(page, '#/settings');
  const custom = page.locator('#appearance').getByRole('radio', { name: 'Custom', exact: true });
  await custom.click();
  await expect(custom).toHaveAttribute('aria-checked', 'true');
  const colours = await custom.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, text: getComputedStyle(el.querySelector('.accentlabel')!).color }));
  expect(colours.bg).not.toBe(colours.text);
});

test('the sidebar keeps its width as its scrollbar appears', async ({ demo: page }) => {
  await page.setViewportSize({ width: 1100, height: 650 });
  const side = page.locator('.sidebar:not(.sidebar-sheet) .side-scroll');
  await expect(side).toBeVisible();
  const before = await side.evaluate((el) => ({ width: el.clientWidth, overflow: el.scrollHeight > el.clientHeight }));
  expect(before.overflow).toBe(true);
  await side.hover();
  const after = await side.evaluate((el) => el.clientWidth);
  expect(after).toBe(before.width);
  await side.evaluate((el) => { el.scrollTop = 100; });
  await expect(side).toHaveClass(/is-scrolling/);
  await side.evaluate(el => { el.scrollTop = 0; });
  const track = page.locator('.sidebar:not(.sidebar-sheet) .side-scroll-track');
  const thumb = track.locator('.side-scroll-thumb');
  const hit = track.locator('.side-scroll-thumb-position');
  await expect(thumb).toBeAttached();
  await side.hover();
  const trackBox = (await track.boundingBox())!, thumbBox = (await thumb.boundingBox())!;
  expect(Math.round(thumbBox.height)).toBe(432);
  const hitBox = (await hit.boundingBox())!;
  await page.mouse.move(hitBox.x + 1, hitBox.y + 10);
  await expect.poll(async () => Math.round((await thumb.boundingBox())!.height)).toBe(436);
  await expect.poll(async () => Math.round((await thumb.boundingBox())!.width)).toBe(6);
  const stableHit = await hit.boundingBox();
  for (let i = 0; i < 4; i += 1) {
    await page.waitForTimeout(100);
    expect(await hit.boundingBox()).toEqual(stableHit);
    expect(Math.round((await thumb.boundingBox())!.width)).toBe(6);
  }
  expect((await thumb.boundingBox())!.y).toBeGreaterThanOrEqual(trackBox.y - 0.5);
  await page.mouse.down();
  await page.mouse.move(hitBox.x + 1, trackBox.y + trackBox.height - 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => side.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(3);
  await expect(track).toHaveClass(/edge-bottom/);
  const end = (await thumb.boundingBox())!;
  expect(end.y + end.height).toBeLessThanOrEqual(trackBox.y + trackBox.height + 0.5);
});

test('a short window still allows dragging the scrollbar to the end', async ({ demo: page }) => {
  await page.setViewportSize({ width: 1100, height: 220 });
  const side = page.locator('.sidebar:not(.sidebar-sheet) .side-scroll');
  const track = page.locator('.sidebar:not(.sidebar-sheet) .side-scroll-track');
  const hit = track.locator('.side-scroll-thumb-position');
  await expect(hit).toBeAttached();
  const trackBox = (await track.boundingBox())!, hitBox = (await hit.boundingBox())!;
  expect(trackBox.height - hitBox.height).toBeGreaterThanOrEqual(15);
  await page.mouse.move(hitBox.x + 1, hitBox.y + 5);
  await page.mouse.down();
  await page.mouse.move(hitBox.x + 1, trackBox.y + trackBox.height - 1, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => side.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(3);
});

test('a short sidebar does not show a scrollbar', async ({ demo: page }) => {
  await page.setViewportSize({ width: 1100, height: 1800 });
  const side = page.locator('.sidebar:not(.sidebar-sheet) .side-scroll');
  await expect.poll(() => side.evaluate(el => el.scrollHeight <= el.clientHeight)).toBe(true);
  await expect(page.locator('.sidebar:not(.sidebar-sheet) .side-scroll-track')).toHaveCount(0);
});

test('release notes omit the withdrawn finish estimate', async ({ demo: page }) => {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('enhanced:changelog', { detail: { versions: ['2.45.0'] } })));
  const dialog = page.getByRole('dialog', { name: 'What’s new since your last visit' });
  await expect(dialog).toContainText('See which display settings have been changed');
  await expect(dialog).not.toContainText('Understand when you could finish today');
  await expect(dialog.locator('[data-changelog-preview="displayChanges"]')).toBeVisible();
});
