import { test, expect, go } from './demo';
import type { Page } from '@playwright/test';

async function showTimeline(page: Page, view: string) {
  await go(page, view);
  const active = page.locator('.screen.active');
  const display = active.getByRole('button', { name: /^Display(?: \d+)?$/ });
  await display.click();
  const menu = active.getByRole('dialog', { name: 'Display', exact: true });
  /* Six layouts sit on two rows of three; five or fewer keep one row. */
  const modes = menu.locator('.display-modes');
  const count = await modes.locator('button').count();
  const tops = await modes.locator('button').evaluateAll((buttons) => [...new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top)))]);
  expect(tops).toHaveLength(count > 5 ? 2 : 1);
  await menu.getByRole('button', { name: 'Timeline', exact: true }).click();
  await expect(menu.getByRole('button', { name: 'Grouping', exact: true })).toHaveCount(0);
  await expect(menu.getByRole('group', { name: 'Scale' })).toBeVisible();
  await display.click();
  await expect(active.locator('.timeline .tl-bar').first()).toBeVisible();
  return { active, display, menu };
}

test('Timeline draws a date-to-deadline window and saves a move from the keyboard', async ({ demo: page }) => {
  const { active } = await showTimeline(page, 'upcoming');
  const range = active.locator('.tl-bar:has(.tl-cap)').first();
  await expect(range).toBeVisible();
  const before = await range.evaluate((bar) => parseFloat((bar as HTMLElement).style.left));
  const width = await range.evaluate((bar) => parseFloat((bar as HTMLElement).style.width));
  expect(width).toBeGreaterThan(56 * 4);
  await range.locator('.tl-hit').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Dates updated')).toBeVisible();
  await expect.poll(() => active.locator('.tl-bar:has(.tl-cap)').first().evaluate((bar) => parseFloat((bar as HTMLElement).style.left))).toBe(before + 56);
});

test('Timeline stretches a one-day bar into a window and keeps its scale', async ({ demo: page }) => {
  const { active, display, menu } = await showTimeline(page, 'upcoming');
  /* A one-day bar in plain view: right of the names, inside the scroller. */
  const index = await active.locator('.tl-bar.is-day:has(.tl-stretch)').evaluateAll((bars) => {
    const frame = document.querySelector('.screen.active .tl-scroll')!.getBoundingClientRect();
    return bars.findIndex((bar) => { const box = bar.getBoundingClientRect(); return box.left > frame.left + 300 && box.right < frame.right - 150 && box.bottom < frame.bottom; });
  });
  expect(index).toBeGreaterThanOrEqual(0);
  const handle = active.locator('.tl-bar.is-day:has(.tl-stretch)').nth(index).locator('.tl-stretch');
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 4, box.y + 8);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(box.x + 4 + i * 20, box.y + 8);
  await expect(page.locator('.calendar-drag-status')).toBeVisible();
  await page.mouse.up();
  await expect(page.getByText('Dates updated')).toBeVisible();
  await active.locator('.tl-scales').getByRole('button', { name: 'Quarter' }).click();
  await expect(active.locator('.timeline')).toHaveClass(/is-quarter/);
  await display.click();
  await expect(menu.getByRole('group', { name: 'Scale' }).getByRole('button', { name: 'Quarter' })).toHaveAttribute('aria-pressed', 'true');
  /* Back to the list: nothing of the Timeline is left behind. */
  await menu.getByRole('button', { name: 'List', exact: true }).click();
  await display.click();
  await expect(active.locator('.timeline')).toHaveCount(0);
});

test('a project offers six layouts on two rows and draws its sections', async ({ demo: page }) => {
  const { active, menu, display } = await showTimeline(page, 'project/site');
  await display.click();
  await expect(menu.locator('.display-modes')).toHaveClass(/is-grid/);
  await expect(menu.locator('.display-modes button')).toHaveCount(6);
  await display.click();
  await expect(active.locator('.tl-ghead .gname').first()).toBeVisible();
  await active.locator('.timeline').getByRole('button', { name: /^No date:/ }).click();
  await expect(active.locator('.calendar-undated')).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('Timeline keeps a narrow names column, each name on two lines at most', async ({ demo: page }) => {
    await go(page, 'upcoming');
    const active = page.locator('.screen.active');
    await active.getByRole('button', { name: /^Display(?: \d+)?$/ }).click();
    await page.getByRole('dialog', { name: 'Display', exact: true }).getByRole('button', { name: 'Timeline', exact: true }).click();
    await page.keyboard.press('Escape');
    const names = active.locator('.timeline .tl-name');
    await expect(names.first()).toBeVisible();
    const checks = await names.evaluateAll((list) => list.map((name) => {
      const title = name.querySelector('.tl-title') as HTMLElement;
      const lines = Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight));
      return { width: Math.round(name.getBoundingClientRect().width), lines };
    }));
    for (const check of checks) {
      expect(check.width).toBe(128);
      expect(check.lines).toBeLessThanOrEqual(2);
    }
    /* The days slide under the names: the bars sit to their right, and the names stay put. */
    const name = (await names.first().boundingBox())!;
    expect(await active.locator('.timeline .tl-lane').first().evaluate((lane) => (lane as HTMLElement).offsetLeft)).toBe(128);
    await active.locator('.tl-scroll').evaluate((box) => { box.scrollLeft += 200; });
    expect((await names.first().boundingBox())!.x).toBeCloseTo(name.x, 0);
  });
});
