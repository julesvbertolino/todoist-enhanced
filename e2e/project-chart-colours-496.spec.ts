import { test, expect, go } from './demo';

test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Uses the development fixture store');

test('the dashboard uses each project colour instead of its rank', async ({ demo: page }) => {
  const expected = await page.evaluate(() => {
    type Project = { name: string; color: string };
    type Store = { getState: () => { snapshot: { projects: Record<string, Project> } }; setState: (value: unknown) => void };
    const store = (window as unknown as { __store: Store }).__store;
    const snapshot = store.getState().snapshot;
    const projects = Object.fromEntries(Object.entries(snapshot.projects).map(([id, project], index) =>
      [id, { ...project, color: index % 2 ? 'sky_blue' : 'berry_red' }]));
    store.setState({ snapshot: { ...snapshot, projects } });
    return Object.fromEntries(Object.values(projects).map((project) => [project.name,
      project.color === 'berry_red' ? 'rgb(184, 37, 95)' : 'rgb(20, 170, 245)']));
  });
  await go(page, '#/insights');
  const chart = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'By project', exact: true }) });
  const rows = chart.locator('.legend li');
  await expect(rows.first()).toBeVisible();
  const actual = await rows.evaluateAll((elements) => elements.map((row) => ({
    name: row.querySelector('.legendname')?.textContent ?? '',
    color: getComputedStyle(row.querySelector('i')!).backgroundColor,
  })));
  const known = actual.filter((row) => expected[row.name]);
  expect(known.length).toBeGreaterThanOrEqual(2);
  for (const row of known) expect(row.color, row.name).toBe(expected[row.name]);
});
