import { test, expect, go } from './demo';

test('moving a list section shows the destination before dropping', async ({ demo: page }) => {
  await page.setViewportSize({ width: 1280, height: 2000 });
  await go(page, '#/project/site');
  const active = page.locator('.screen.active');
  const heads = active.locator('.ghead:has(.sectiondrag)');
  const names = () => active.locator('.gnamefield, .gnamearea').evaluateAll(nodes => nodes.map(node => (node as HTMLTextAreaElement).value));
  expect(await names()).toEqual(['To do', 'In progress', 'To review']);
  await heads.first().hover();
  const grip = heads.first().locator('.sectiondrag');
  const from = (await grip.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 3 });
  const to = (await heads.nth(2).boundingBox())!;
  await page.mouse.move(to.x + to.width / 2, to.y + 5, { steps: 18 });
  await expect(page.locator('.dragoverlay.section')).toBeVisible();
  await expect(active.locator('.group').filter({ hasText: 'To review' }).locator('.section-position.before.over')).toBeAttached();
  await page.mouse.up();
  await expect.poll(names).toEqual(['In progress', 'To do', 'To review']);
});

test('list sections move aside live and the preview clears on cancellation', async ({ demo: page }) => {
  await page.setViewportSize({ width: 1280, height: 2000 });
  await go(page, '#/project/site');
  const active = page.locator('.screen.active');
  const heads = active.locator('.ghead:has(.sectiondrag)');
  await heads.first().hover();
  const grip = (await heads.first().locator('.sectiondrag').boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + 12, { steps: 3 });
  const target = (await heads.nth(2).boundingBox())!;
  await page.mouse.move(target.x + target.width / 2, target.y + 5, { steps: 18 });
  await expect(active.locator('.section-list-source')).toHaveCSS('opacity', '0');
  await expect(active.locator('.group[data-section-id]').nth(1)).not.toHaveCSS('transform', 'none');
  await expect(active.locator('.section-position.over')).toHaveCount(1);
  await expect(active.locator('.section-position.over')).toHaveCSS('pointer-events', 'none');
  await page.keyboard.press('Escape');
  await expect(active.locator('.section-list-source')).toHaveCount(0);
  await expect(active.locator('.mode.section-list-reordering')).toHaveCount(0);
});
