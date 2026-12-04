import { test, expect, go } from './demo';

test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Uses the development fixture store');
test('Someday renders a description with an unfinished long link', async ({ demo: page }) => {
  await page.evaluate(() => {
    const store = (window as any).__store; // eslint-disable-line @typescript-eslint/no-explicit-any
    const state = store.getState();
    const example = Object.values(state.snapshot.items)[0] as Record<string, unknown>;
    store.setState({ snapshot: { ...state.snapshot, items: { 'description-590': { ...example, id: 'description-590', content: 'Long description regression', description: `[broken](https://example.com/${'a'.repeat(12_000)}`, parent_id: null, checked: false, is_deleted: false, labels: [], due: null, deadline: null } } } });
  });
  await go(page, '#/someday');
  const row = page.locator('.screen.active [data-task-id="description-590"]');
  await expect(row).toBeVisible();
  await expect(row.locator('.tdesc')).toContainText('broken');
});
