import { test, expect } from './demo';

test.describe('activity log prototype (#440)', () => {
  test('a task switches between comments and activity, and reads nothing until asked', async ({ demo }) => {
    await demo.locator('[data-task-id] .ttitle').first().click();
    const tabs = demo.locator('.taskthread-switch');
    await expect(tabs).toBeVisible();
    await expect(demo.locator('.activitylog')).toHaveCount(0);
    await tabs.getByRole('tab', { name: 'Activity' }).click();
    await expect(demo.locator('.activitylog .act-group').first()).toBeVisible();
    await tabs.getByRole('tab', { name: /Comments/ }).click();
    await expect(demo.locator('.activitylog')).toHaveCount(0);
  });

  test('the project menu opens its activity', async ({ demo }) => {
    await demo.goto('/#/project/personal');
    await demo.locator('.pmenu-wrap button').first().click();
    await demo.getByRole('menuitem', { name: 'Show activity' }).click();
    const dialog = demo.locator('.projectlog');
    await expect(dialog.locator('.activitylog .act-group').first()).toBeVisible();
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

test.describe('project comments and activity (#666)', () => {
  test('the project menu offers Comments, writes one, and switches to the activity in place', async ({ demo }) => {
    await demo.goto('/#/project/personal');
    await demo.locator('.pmenu-wrap button').first().click();
    await demo.getByRole('menuitem', { name: 'Comments' }).click();
    const dialog = demo.locator('.projectlog');
    await expect(dialog.getByRole('tab', { name: 'Comments' })).toHaveAttribute('aria-selected', 'true');
    await dialog.locator('.comment-new textarea').fill('A note for the whole project');
    await dialog.locator('.comment-new textarea').press('Control+Enter');
    await expect(dialog.getByText('A note for the whole project')).toBeVisible();
    await dialog.getByRole('tab', { name: 'Activity' }).click();
    await expect(dialog.locator('.activitylog')).toBeVisible();
    await expect(dialog).toBeVisible();
  });
});
