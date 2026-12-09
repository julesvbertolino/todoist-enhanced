import { test, expect, go, rows, titles } from './demo';

// Hiding tasks by tag from the Display panel (#606), on the demo account.
test('Display → Hide tags removes tasks carrying the tag and keeps the rest', async ({ demo }) => {
  await go(demo, '#/label/quick');
  const before = await titles(demo);
  expect(before.length).toBeGreaterThan(1);

  await go(demo, '#/upcoming');
  await demo.getByRole('button', { name: /^Display/ }).click();
  await demo.getByRole('button', { name: /^Hide tags/ }).click();
  await demo.getByRole('dialog', { name: 'Hide tags' }).getByText('quick', { exact: true }).click();
  await demo.getByRole('dialog', { name: 'Hide tags' }).getByText('quick', { exact: true }).waitFor();
  await demo.keyboard.press('Escape');
  await expect(demo.getByRole('button', { name: /^Display/ })).toContainText('1');
  for (const title of before) await expect(rows(demo).filter({ hasText: title })).toHaveCount(0);

  // Hiding a tag takes it off "Tags" (keep), so the two lists never contradict each other.
  await expect(demo.getByRole('button', { name: /^Hide tags: quick/ })).toBeVisible();
  await expect(demo.getByRole('button', { name: /^Tags: Any tag/ })).toBeVisible();
});
