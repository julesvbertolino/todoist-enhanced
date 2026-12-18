import { test, expect, row } from './demo';

test('formatted title and description keep their position while editing', async ({ demo: page }) => {
  const task = row(page, 'Rebuild the home page');
  const id = await task.getAttribute('data-task-id');
  await page.evaluate((taskId) => {
    const store = (window as unknown as { __store: { getState(): { snapshot: { items: Record<string, { content: string; description: string }> } }; setState(patch: object): void } }).__store;
    const state = store.getState();
    store.setState({ snapshot: { ...state.snapshot, items: { ...state.snapshot.items, [taskId!]: { ...state.snapshot.items[taskId!], content: '**Rebuild** the home page', description: 'A clear description for the task.' } } } });
  }, id);
  await page.locator(`[data-task-id="${id}"] .ttitle`).first().click();
  const title = page.locator('.detail-content .titleview');
  const description = page.locator('.detail-content .descview .md');
  const beforeTitle = await title.evaluate(el => { const r = document.createRange(); r.selectNodeContents(el); const box = r.getBoundingClientRect(); return { x: box.x, y: box.y }; });
  const beforeDescription = (await description.boundingBox())!;
  await title.click();
  const editTitle = page.locator('.detail-content .mdedit.title .cm-content');
  const editDescription = page.locator('.detail-content .descedit.detail .cm-content');
  await expect(editTitle).toBeVisible();
  await expect(editDescription).toBeVisible();
  const afterTitle = await editTitle.evaluate(el => { const r = document.createRange(); r.selectNodeContents(el); const box = r.getBoundingClientRect(); return { x: box.x, y: box.y }; });
  const afterDescription = (await editDescription.boundingBox())!;
  expect(Math.abs(afterTitle.x - beforeTitle.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(afterTitle.y - beforeTitle.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(afterDescription.x - beforeDescription.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(afterDescription.y - beforeDescription.y)).toBeLessThanOrEqual(1);
});

test('clicking the description keeps a plain title and description aligned', async ({ demo: page }) => {
  const task = row(page, 'Rebuild the home page');
  const id = await task.getAttribute('data-task-id');
  await page.evaluate((taskId) => {
    const store = (window as unknown as { __store: { getState(): { snapshot: { items: Record<string, { content: string; description: string }> } }; setState(patch: object): void } }).__store;
    const state = store.getState();
    store.setState({ snapshot: { ...state.snapshot, items: { ...state.snapshot.items, [taskId!]: { ...state.snapshot.items[taskId!], description: 'A clear description for the task.' } } } });
  }, id);
  await task.locator('.ttitle').click();
  const title = page.locator('.detail-content .titlefield');
  const desc = page.locator('.detail-content .descview .md');
  const beforeTitle = (await title.boundingBox())!;
  const beforeDescription = (await desc.boundingBox())!;
  await desc.click();
  const afterTitle = (await title.boundingBox())!;
  const afterDescription = (await page.locator('.detail-content .descedit.detail .cm-content').boundingBox())!;
  expect(Math.abs(afterTitle.x - beforeTitle.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(afterTitle.y - beforeTitle.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(afterDescription.x - beforeDescription.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(afterDescription.y - beforeDescription.y)).toBeLessThanOrEqual(1);
});
