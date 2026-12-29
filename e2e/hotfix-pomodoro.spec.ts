import { test, expect } from './demo';

test('Pomodoro starts, pauses and ends across two tabs', async ({ demo: first, context }) => {
  const second = await context.newPage();
  await second.goto('/');
  const demo = second.getByRole('button', { name: 'Explore with demo data' });
  const a = first.locator('.screen.active [data-tour="pomodoro"]');
  const b = second.locator('.screen.active [data-tour="pomodoro"]');
  // Whichever screen the tab lands on, once it has landed.
  const enter = async () => {
    await expect(demo.or(b).first()).toBeVisible();
    if (await demo.isVisible()) await demo.click();
  };
  await enter();
  await expect(b).toBeVisible();
  await a.getByRole('button', { name: 'Start a 25 minute Pomodoro' }).click();
  await expect(b.getByRole('button', { name: 'Pause' })).toBeVisible();
  await b.getByRole('button', { name: 'Pause' }).click();
  await expect(a.getByRole('button', { name: 'Resume' })).toBeVisible();
  await a.getByRole('button', { name: 'Pomodoro session' }).click();
  await first.getByRole('button', { name: 'End session' }).click();
  await expect(b.getByRole('button', { name: 'Start a 25 minute Pomodoro' })).toBeVisible();
  await second.reload();
  await enter();
  await expect(b.getByRole('button', { name: 'Start a 25 minute Pomodoro' })).toBeVisible();
});
