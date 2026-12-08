import { test, expect, go, rows } from './demo';
import type { Page } from '@playwright/test';

type TestStore = {
  getState: () => { snapshot: Record<string, unknown> };
  setState: (value: Record<string, unknown>) => void;
};

/** Timers of 30 ms set by the page in the next `ms`, the step the section reveal polls at. */
const pollsDuring = (page: Page, ms: number) => page.evaluate((span) => new Promise<number>((resolve) => {
  const original = window.setTimeout;
  let count = 0;
  window.setTimeout = ((handler: TimerHandler, delay?: number, ...rest: unknown[]) => {
    if (delay === 30) count += 1;
    return original(handler, delay, ...rest);
  }) as typeof window.setTimeout;
  original(() => { window.setTimeout = original; resolve(count); }, span);
}), ms);

test('revealing a section stops looking when the layout has no sections (#615)', async ({ demo: page }) => {
  await go(page, '#/project/site');
  await page.locator('.screen.active .vtabs-list .vtab.on [role="tab"]').click();
  await page.locator('.anchored .display-modes button[title="Calendar"]').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.anchored')).toHaveCount(0);
  await expect(page.locator('.screen.active [data-section-name]')).toHaveCount(0);
  await page.evaluate(() => { window.location.hash = '#/project/site?section=s-todo'; });
  await page.waitForTimeout(1_500);
  await expect(page.locator('.screen.active [data-section-name]')).toHaveCount(0);
  expect(await pollsDuring(page, 2_000)).toBe(0);
});

test('revealing a section still scrolls to it in a list (#615)', async ({ demo: page }) => {
  await go(page, '#/project/site?section=s-todo');
  await expect(page.locator('.screen.active .group.section-reveal')).toHaveCount(1);
  await expect(page.locator('.screen.active .group.section-reveal [data-section-name="s-todo"]')).toHaveCount(1);
});

test.describe('the day picker (#612)', () => {
  test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Edits the account through the development store');
  /** Takes away the tasks of the group the day picker sits in, and leaves the rest of the week. */
  const emptyUntimed = (page: Page) => page.evaluate(() => {
    const group = document.querySelector('.screen.active .daynav')!.closest('.group')!;
    const ids = new Set(Array.from(group.querySelectorAll('[data-task-id]')).map((row) => row.getAttribute('data-task-id')));
    const store = (window as unknown as { __store: TestStore }).__store;
    const snapshot = store.getState().snapshot as { items: Record<string, unknown> };
    store.setState({ snapshot: { ...snapshot, items: Object.fromEntries(Object.entries(snapshot.items).filter(([id]) => !ids.has(id))) } });
    return ids.size;
  });

  test('stays in My Week when the day has nothing left to place', async ({ demo: page }) => {
    await go(page, '#/week');
    await expect(page.locator('.screen.active .daynav')).toBeVisible();
    expect(await emptyUntimed(page)).toBeGreaterThan(0);
    await expect(rows(page).first()).toBeVisible();
    await expect(page.locator('.screen.active .daynav')).toBeVisible();
    await page.locator('.screen.active .daynav-chevron').click();
    await expect(page.getByRole('dialog', { name: 'Go to another day' })).toBeVisible();
  });

  test('adds no empty group to Today', async ({ demo: page }) => {
    await go(page, '#/today');
    const before = await page.locator('.screen.active .group').count();
    await page.evaluate(() => {
      const store = (window as unknown as { __store: TestStore }).__store;
      store.setState({ snapshot: { ...store.getState().snapshot, items: {} } });
    });
    await expect(rows(page)).toHaveCount(0);
    expect(before).toBeGreaterThan(0);
    await expect(page.locator('.screen.active .group')).toHaveCount(0);
  });
});
