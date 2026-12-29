import { expect, test } from './demo';

test('search keeps late exact matches, stable ties and every result on the full page', async ({ demo: page }) => {
  test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Seeds tasks in the development demo store');
  await page.evaluate(async () => {
    const path = '/src/store/store.ts';
    const { useStore } = await import(path);
    const { snapshot } = useStore.getState();
    const items = { ...snapshot.items };
    const base = Object.values(snapshot.items)[0] as Record<string, unknown>;
    for (let i = 0; i <= 40; i++) {
      const id = 'search-' + i;
      items[id] = { ...base, id, content: i === 40 ? 'Zéphyr' : 'Zéphyr ' + i,
        checked: false, is_deleted: false, project_id: 'site', parent_id: null, section_id: null };
    }
    useStore.setState({ snapshot: { ...snapshot, items } });
  });
  await page.getByRole('button', { name: /Search.*⌘K/ }).click();
  const field = page.getByRole('searchbox', { name: /Search/i });
  await field.fill('zephyr');
  const hits = page.locator('.sresults strong');
  await expect(hits).toHaveCount(30);
  await expect(hits.first()).toHaveText('Zéphyr');
  await expect(hits.last()).toHaveText('Zéphyr 28');
  await field.press('Enter');
  await expect(page.locator('.search-page [data-task-id^="search-"]')).toHaveCount(41);
});
