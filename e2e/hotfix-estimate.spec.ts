import { test, expect } from './demo';

test.use({ hasTouch: true });
test('a touch on an estimate choice wins over an empty draft blur', async ({ demo: page }) => {
  const first = page.locator('.screen.active .task[data-task-id]').first();
  const id = await first.getAttribute('data-task-id');
  if (!id) throw new Error('Task has no id');
  const task = page.locator(`.screen.active .task[data-task-id="${id}"]`);
  await first.hover();
  await task.locator('.trow-end').getByRole('button', { name: 'Set an estimate' }).click();
  const panel = page.locator('.durationbody');
  const input = panel.locator('input');
  await expect(input).toBeFocused();
  await input.fill('');
  const choice = panel.getByRole('button', { name: '15 min', exact: true });
  const box = await choice.boundingBox();
  if (!box) throw new Error('Estimate choice is not visible');
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(panel).toHaveCount(0);
  await expect(task.locator('.meta')).toContainText('15 min');
});
