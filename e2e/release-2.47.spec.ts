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

test('the Quick task limit keeps an invalid entry on screen with its error (#614)', async ({ demo: page }) => {
  await go(page, '#/settings');
  const input = page.getByRole('textbox', { name: 'Quick task limit (minutes)' });
  const error = page.getByRole('alert').filter({ hasText: 'whole number' });
  for (const wrong of ['0', 'abc']) {
    await input.fill(wrong);
    await input.blur();
    await expect(error).toBeVisible();
    await expect(error).toHaveClass(/capalert/);
    await expect(input).toHaveValue(wrong);
  }
  await input.fill('12');
  await expect(error).toHaveCount(0);
  await input.blur();
  await expect(input).toHaveValue('12');
});

test.describe('Review (#616)', () => {
  test('keeps the finished list in place when it is sorted again', async ({ demo: page }) => {
    await go(page, '#/review');
    await page.getByRole('button', { name: 'Weekly', exact: true }).click();
    await page.getByRole('button', { name: /^Finished, step/ }).click();
    const list = page.locator('.screen.active .reviewlist.scrolls');
    await expect(list.locator('.reviewrow').first()).toBeVisible();
    await list.evaluate((node) => { (node as HTMLElement & { mark?: boolean }).mark = true; });
    await page.getByRole('button', { name: 'By priority', exact: true }).click();
    await expect(list.locator('.reviewrow').first()).toBeVisible();
    // The same list, not a new one: rebuilt, it lost its scroll and the focus in it.
    expect(await list.evaluate((node) => (node as HTMLElement & { mark?: boolean }).mark === true)).toBe(true);
  });

  test('a task completed then undone can be completed again', async ({ demo: page }) => {
    await go(page, '#/review');
    await page.getByRole('button', { name: 'Daily', exact: true }).click();
    await page.getByRole('button', { name: /^Behind schedule, step/ }).click();
    const first = page.locator('.screen.active .reviewrow').first();
    const title = await first.locator('.ttitle').innerText();
    const named = page.locator('.screen.active .reviewrow').filter({ has: page.locator('.ttitle', { hasText: title }) });
    await first.getByRole('checkbox', { name: 'Complete task' }).click();
    await expect(named).toHaveCount(0);
    await page.locator('.toast').getByRole('button', { name: /Undo/ }).click();
    await expect(named).toHaveCount(1);
    await expect(named).not.toHaveClass(/settling/);
    await expect(named.getByRole('checkbox', { name: 'Complete task' })).toHaveAttribute('aria-checked', 'false');
  });
});

test.describe('Review step counts (#616)', () => {
  test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Edits the account through the development store');
  test('match the rows the assignee filter shows', async ({ demo: page }) => {
    await page.evaluate(() => {
      const store = (window as unknown as { __store: TestStore }).__store;
      const snapshot = store.getState().snapshot as { items: Record<string, Record<string, unknown>>; user: { id: string } };
      const base = Object.values(snapshot.items)[0];
      const date = new Date(); date.setDate(date.getDate() - 1);
      const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const items = { ...snapshot.items, '616-mine': { ...base, id: '616-mine', content: '616 mine', project_id: 'site', section_id: null, parent_id: null,
        checked: false, is_deleted: false, labels: [], responsible_uid: snapshot.user.id, due: { date: day, string: day, timezone: null, lang: 'en', is_recurring: false } } };
      store.setState({ snapshot: { ...snapshot, items } });
    });
    await go(page, '#/review');
    await page.getByRole('button', { name: 'Daily', exact: true }).click();
    await page.getByRole('button', { name: /^Behind schedule, step/ }).click();
    await page.getByRole('button', { name: /^Assigned to:/ }).click();
    await page.getByRole('dialog', { name: 'Assigned to', exact: true }).getByRole('checkbox', { name: 'Nobody', exact: true }).uncheck();
    await page.keyboard.press('Escape');
    await expect(page.locator('.screen.active .reviewrow').first()).toBeVisible();
    const shown = await page.locator('.screen.active .reviewrow').count();
    await expect(page.locator('.screen.active .reviewpip.current b')).toHaveText(String(shown));
  });
});

test.describe('full-screen Pomodoro (#613)', () => {
  const openFocus = async (page: Page, title?: string) => {
    await go(page, '#/inbox');
    const target = title ? rows(page).filter({ has: page.locator('.ttitle', { hasText: title }) }).first() : rows(page).first();
    await target.locator('.ttitle').click();
    const detail = page.getByRole('dialog').filter({ has: page.locator('.pomo-control') });
    await detail.locator('.pomo-main').click();
    if (!await page.locator('.pomo-fs').isVisible()) await detail.locator('.pomo-pause').last().click();
    await expect(page.locator('.pomo-fs')).toBeVisible();
    return page.locator('.pomo-fs');
  };

  test('nothing behind it answers the keyboard', async ({ demo: page }) => {
    const focus = await openFocus(page);
    await focus.locator('header button').focus();
    for (const key of ['q', 'Meta+k', 'Control+k', 'e']) await page.keyboard.press(key);
    await page.waitForTimeout(300);
    await expect(page.locator('.overlay.open')).toHaveCount(0);
    await expect(focus).toBeVisible();
  });

  test('Tab stays inside it', async ({ demo: page }) => {
    const focus = await openFocus(page);
    await focus.locator('header button').focus();
    for (let n = 0; n < 25; n += 1) {
      await page.keyboard.press(n % 2 ? 'Shift+Tab' : 'Tab');
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('.pomo-fs'))).toBe(true);
    }
  });

  test('the description editor draws its menus above it, and Escape there keeps it open', async ({ demo: page }) => {
    const focus = await openFocus(page);
    await focus.locator('.descview').click();
    const editor = focus.locator('.descedit .cm-content');
    await editor.click();
    // The first task differs with the time of day: start from an empty line, where `/` opens the menu.
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('/');
    const slash = page.locator('.md-slash');
    await expect(slash).toBeVisible();
    const box = (await slash.boundingBox())!;
    expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.md-slash'), [box.x + box.width / 2, box.y + 10])).toBe(true);
    await page.keyboard.press('Escape');
    await expect(slash).toHaveCount(0);
    await expect(focus).toBeVisible();
  });

  test('an uncompletable task has no checkbox and keeps its marker when renamed', async ({ demo: page }) => {
    await go(page, '#/inbox');
    const task = rows(page).first();
    const title = await task.locator('.ttitle').innerText();
    await task.click({ button: 'right' });
    await page.getByRole('menu').last().getByRole('button', { name: 'Make uncompletable' }).click();
    const focus = await openFocus(page, title);
    await expect(focus.getByRole('checkbox', { name: 'Complete task' })).toHaveCount(0);
    await focus.locator('.pomo-fs-title').fill('Renamed standing task');
    await focus.locator('.pomo-fs-title').press('Enter');
    await focus.locator('header button').click();
    await page.keyboard.press('Escape');
    await expect(rows(page).filter({ hasText: 'Renamed standing task' }).first()).toHaveAttribute('data-uncompletable', '');
  });
});

test('a repeating task ticked off in "I have time" can be ticked again where it moved (#616)', async ({ demo: page }) => {
  await go(page, '#/week');
  await page.locator('.screen.active .timepill').getByRole('button', { name: 'I have time' }).click();
  const panel = page.locator('.timepanel');
  await panel.getByRole('button', { name: 'Everywhere', exact: true }).click();
  await panel.getByRole('button', { name: '1 h', exact: true }).click();
  // Every day at 14:00: ticked off, it moves to tomorrow and stays in the panel.
  const daily = panel.locator('.timerow').filter({ hasText: 'Take out the recycling' });
  await daily.getByRole('checkbox', { name: 'Complete task' }).click();
  await expect(daily.locator('.timewhere')).toHaveText(/^Tomorrow/);
  await expect(daily).not.toHaveClass(/settling/);
  await expect(daily.getByRole('checkbox', { name: 'Complete task' })).toHaveAttribute('aria-checked', 'false');
});
