import { test, expect, go } from './demo';

test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Uses the development fixture store');
type Store = { getState: () => { snapshot: { items: Record<string, Record<string, unknown>> }; setViewPrefs: (key: string, prefs: Record<string, unknown>) => void }; setState: (value: unknown) => void };

test('a collapsed priority column accepts a drop, Undo restores it, and its state survives navigation', async ({ demo: page }) => {
  await page.evaluate(() => {
    const store = (window as unknown as { __store: Store }).__store;
    const state = store.getState(), snapshot = state.snapshot;
    const base = Object.values(snapshot.items)[0];
    const items = Object.fromEntries(Object.entries(snapshot.items).filter(([, item]) => item.project_id !== 'site'));
    for (const [id, priority] of [['rail-source', 2], ['rail-target', 4]] as const) {
      items[id] = { ...base, id, content: id, project_id: 'site', section_id: 's-todo', parent_id: null,
        labels: [], priority, checked: false, is_deleted: false, description: '', responsible_uid: null };
    }
    store.setState({ snapshot: { ...snapshot, items } });
    state.setViewPrefs('project:site', { mode: 'board', group: 'priority', sort: 'priority' });
  });
  await go(page, '#/project/site');
  const rail = page.getByRole('button', { name: 'Collapse P1' });
  await rail.click();
  const expanded = page.getByRole('button', { name: 'Expand P1' });
  await expect(expanded).toBeFocused();
  await expect(expanded.locator('small')).toHaveText('1');
  const source = page.locator('[data-task-id="rail-source"]');
  const a = (await source.boundingBox())!, b = (await expanded.boundingBox())!;
  await page.mouse.move(a.x + 70, a.y + 12);
  await page.mouse.down();
  await page.mouse.move(a.x + 80, a.y + 12, { steps: 5 });
  await page.mouse.move(b.x + b.width / 2, b.y + 60, { steps: 20 });
  await expect(expanded.locator('..')).toHaveClass(/dropping/);
  await page.mouse.up();
  await expect(expanded.locator('small')).toHaveText('2');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(expanded.locator('small')).toHaveText('1');
  await go(page, '#/upcoming');
  await go(page, '#/project/site');
  await expect(page.getByRole('button', { name: 'Expand P1' })).toBeVisible();
  await page.getByRole('button', { name: 'Expand all' }).click();
  await expect(page.getByRole('button', { name: 'Collapse P1' })).toBeFocused();
});

test('a collapsed column keeps its page width on a phone', async ({ demo: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '#/upcoming');
  await page.getByRole('button', { name: 'Display' }).click();
  await page.getByRole('button', { name: 'Board', exact: true }).first().click();
  await page.getByRole('button', { name: 'Done' }).click();
  const button = page.locator('.screen.active .board-collapse').first();
  const before = await button.locator('..').locator('..').boundingBox();
  await button.click();
  const rail = page.locator('.screen.active .board-rail').first();
  const after = await rail.locator('..').boundingBox();
  expect(Math.abs(before!.width - after!.width)).toBeLessThan(2);
  const board = page.locator('.screen.active .board');
  const dots = page.locator('.screen.active .boarddots i');
  await board.evaluate((element) => { element.scrollLeft = element.scrollWidth; });
  await expect(dots.last()).toHaveClass(/on/);
  await board.evaluate((element) => { element.scrollLeft = 0; });
  await expect(dots.first()).toHaveClass(/on/);
  await rail.click();
  await expect(page.locator('.screen.active .board-rail')).toHaveCount(0);
});

test('a section can move past a collapsed section', async ({ demo: page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await go(page, '#/project/site');
  const screen = page.locator('.screen.active');
  await screen.getByRole('button', { name: 'Display', exact: true }).click();
  await screen.getByRole('button', { name: 'Board', exact: true }).click();
  await page.keyboard.press('Escape');
  const columns = screen.locator('.board > div:has(> .col .chead[aria-label])');
  await expect.poll(() => columns.count()).toBeGreaterThanOrEqual(3);
  const original = await columns.locator('.chead-title .gnamewrap').allTextContents();
  await columns.nth(1).locator('.board-collapse').click();
  const first = screen.locator('.board > div:has(> .col .chead[aria-label])').first();
  const last = screen.locator('.board > div:has(> .col .chead[aria-label])').nth(1);
  const source = (await first.locator('.chead').boundingBox())!;
  const target = (await last.boundingBox())!;
  await page.mouse.move(source.x + source.width - 48, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width * .8, target.y + 20, { steps: 15 });
  await expect(first.locator('.col')).toHaveClass(/section-carrying/);
  await page.mouse.up();
  const all = screen.locator('.board > div:has(> .col)');
  await expect(all.nth(1).locator('.board-rail strong')).toHaveText(original[1]);
  await expect(all.nth(3).locator('.chead-title')).toContainText(original[0]);
});
