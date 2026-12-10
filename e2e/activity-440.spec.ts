import { test, expect } from './demo';

test.describe('activity log prototype (#440)', () => {
  test('a task shows its history only once asked, and the designs switch', async ({ demo }) => {
    await demo.locator('[data-task-id] .ttitle').first().click();
    const toggle = demo.locator('.history-toggle');
    await expect(toggle).toBeVisible();
    await expect(demo.locator('.activitylog')).toHaveCount(0);
    await toggle.click();
    await expect(demo.locator('.activitylog .act-item, .activitylog .act-row, .activitylog .act-card, .activitylog .act-group').first()).toBeVisible();
    await demo.getByRole('button', { name: 'B · Compact' }).click();
    await expect(demo.locator('.act-b').first()).toBeVisible();
  });

  test('the project menu opens activity and comments in one dialog', async ({ demo }) => {
    await demo.goto('/#/project/personal');
    await demo.locator('.pmenu-wrap button').first().click();
    await demo.getByRole('menuitem', { name: 'Show activity' }).click();
    const dialog = demo.locator('.projectlog');
    await expect(dialog.locator('.activitylog')).toBeVisible();
    await dialog.getByRole('tab', { name: 'Comments' }).click();
    await expect(dialog.locator('.activitylog')).toHaveCount(0);
    await dialog.getByRole('tab', { name: 'Activity' }).click();
    await expect(dialog.locator('.activitylog')).toBeVisible();
  });

  test('the account page lists events and asks for more only on request', async ({ demo }) => {
    await demo.goto('/#/activity');
    await expect(demo.locator('.activitylog .act-dayhead').first()).toBeVisible();
    const more = demo.getByRole('button', { name: 'Show 30 more' });
    await expect(more).toBeVisible();
    await expect(demo.getByText('30 events')).toBeVisible();
    await more.click();
    await expect(demo.getByText(/^(?!30 )\d+ events$/)).toBeVisible();
  });
});
