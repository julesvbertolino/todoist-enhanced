import { test, expect, row, rows } from './demo';

/* #375: ticking a task says so, with an Undo, on every platform. */

const undoToast = (page: import('@playwright/test').Page) => page.locator('.toast').filter({ hasText: 'Task completed' });

test('completing a task offers Undo, which reopens it in place', async ({ demo: page }) => {
  await page.goto('/#/week');
  const first = rows(page).first();
  const title = await first.locator('.ttitle').innerText();
  await row(page, title).getByRole('checkbox', { name: 'Complete task' }).click();

  const toast = undoToast(page);
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: /Undo/ }).click();
  await expect(toast).toHaveCount(0);
  await expect(row(page, title)).toBeVisible();
  await expect(row(page, title).getByRole('checkbox', { name: 'Complete task' })).toBeVisible();
});

test('ticking several tasks quickly keeps a single toast', async ({ demo: page }) => {
  await page.goto('/#/week');
  for (let n = 0; n < 3; n += 1) {
    await rows(page).nth(0).getByRole('checkbox', { name: 'Complete task' }).click();
    await page.waitForTimeout(550);
  }
  await expect(page.locator('.toast')).toHaveCount(1);
});

test('the Undo button is readable on the toast, in light and dark', async ({ demo: page }) => {
  await page.goto('/#/week');
  const contrast = () => page.evaluate(() => {
    /* A mixed colour is reported as color(srgb 0.9 0.5 0.5), not rgb(...). */
    const parse = (value: string) => {
      const numbers = (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      return value.startsWith('color(') ? numbers.map((n) => n * 255) : numbers;
    };
    const lum = ([r, g, b]: number[]) => {
      const [x, y, z] = [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * x + 0.7152 * y + 0.0722 * z;
    };
    const toast = document.querySelector('.toast')!;
    const button = toast.querySelector('.toastundo')!;
    const [a, b] = [lum(parse(getComputedStyle(button).color)), lum(parse(getComputedStyle(toast).backgroundColor))];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    await rows(page).first().getByRole('checkbox', { name: 'Complete task' }).click();
    await expect(undoToast(page)).toBeVisible();
    expect(await contrast(), `${theme} contrast`).toBeGreaterThanOrEqual(4.5);
    await undoToast(page).getByRole('button', { name: /Undo/ }).click();
  }
});

test('on a phone the toast sits above the tab bar and Undo works', async ({ demo: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/week');
  await rows(page).first().getByRole('checkbox', { name: 'Complete task' }).click();
  const toast = undoToast(page);
  await expect(toast).toBeVisible();
  const tabs = page.locator('nav.mobile-nav');
  await expect(tabs).toBeVisible();
  const box = (await toast.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual((await tabs.boundingBox())!.y);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  await toast.getByRole('button', { name: /Undo/ }).click();
  await expect(toast).toHaveCount(0);
});

test('the 2.44.0 changelog shows the entry with its picture', async ({ demo: page }, testInfo) => {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('enhanced:changelog', { detail: { versions: ['2.44.0'] } })));
  const dialog = page.getByRole('dialog', { name: 'What’s new since your last visit' });
  await expect(dialog).toContainText('Undo a completed task');
  const picture = dialog.locator('[data-changelog-preview="completionUndo"]');
  await expect(picture).toBeVisible();
  await expect(picture.locator('img')).toBeVisible();
  await expect(picture.locator('img')).toHaveJSProperty('complete', true);
  await picture.screenshot({ path: testInfo.outputPath('changelog-picture.png') });
});
