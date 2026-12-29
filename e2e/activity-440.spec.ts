import { test, expect } from './demo';

test.describe('activity log prototype (#440)', () => {
  test('a task has no Comments / Activity switch: its history opens in a dialog from "…", and reads nothing until then (#680)', async ({ demo }) => {
    await demo.locator('[data-task-id] .ttitle').first().click();
    await expect(demo.locator('.taskthread-switch')).toHaveCount(0);
    await expect(demo.locator('.activitylog')).toHaveCount(0);
    await demo.locator('.detail-tools').getByRole('button', { name: 'More actions' }).click();
    await demo.locator('.opt', { hasText: 'Activity' }).click();
    const dialog = demo.locator('.tasklog');
    await expect(dialog.locator('.activitylog .act-group').first()).toBeVisible();
    await demo.keyboard.press('Escape');
    await expect(demo.locator('.tasklog')).toHaveCount(0);
  });

  test('the account page narrows by type of action and clears its filters (#680)', async ({ demo }) => {
    await demo.goto('/#/activity');
    await expect(demo.locator('.activitylog .act-group').first()).toBeVisible();
    await demo.getByRole('button', { name: /^Action:/ }).click();
    await demo.getByRole('option', { name: 'Completed' }).click();
    await expect(demo.locator('.actf.set[data-filter="kind"]')).toContainText('Completed');
    await demo.getByRole('button', { name: /Clear this filter/ }).click();
    await expect(demo.locator('.actf.set')).toHaveCount(0);
  });

  test('⌘K reaches the activity page (#680)', async ({ demo }) => {
    await demo.keyboard.press('Control+k');
    await demo.getByRole('option', { name: /Activity/ }).first().click();
    await expect(demo).toHaveURL(/#\/activity/);
  });

  test('the project menu opens its activity', async ({ demo }) => {
    await demo.goto('/#/project/personal');
    await demo.locator('.pmenu-wrap button').first().click();
    await demo.getByRole('menuitem', { name: 'Activity', exact: true }).click();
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

test.describe('the activity page, refined', () => {
  test('filters are the app\'s own chips and menus, and the page is centred', async ({ demo }) => {
    await demo.goto('/#/activity');
    const log = demo.locator('.activitylog');
    await expect(log.locator('.act-group').first()).toBeVisible();
    await expect(log.locator('select')).toHaveCount(0);
    // One row of named filters, the action among them: nothing is a second row of buttons.
    for (const name of ['Action', 'Workspace', 'Project', 'Tag', 'Person', 'Date']) await expect(log.getByRole('button', { name: new RegExp(`^${name}:`) })).toBeVisible();
    await expect(log.locator('.act-kinds')).toHaveCount(0);
    const before = (await log.locator('.act-filterbar').boundingBox())!.height;
    await log.getByRole('button', { name: /^Action:/ }).click();
    // The list is wider than the chip it opens from, so its lines read.
    expect((await demo.locator('.popover.listbox.act-pop').boundingBox())!.width).toBeGreaterThanOrEqual(259);
    await demo.getByRole('option', { name: 'Added' }).click();
    await expect(log.locator('.actf.set[data-filter="kind"]')).toContainText('Added');
    // Setting a filter does not move what is under the row.
    expect((await log.locator('.act-filterbar').boundingBox())!.height).toBe(before);
    await log.getByRole('button', { name: /Clear this filter/ }).click();
    await expect(log.locator('.actf.set')).toHaveCount(0);
    const box = await demo.locator('.activitypage').boundingBox();
    const frame = await demo.locator('.screen.active').boundingBox();
    expect(box && frame && Math.abs((box.x - frame.x) - (frame.x + frame.width - box.x - box.width))).toBeLessThan(16);
    await log.getByRole('button', { name: /^Date:/ }).click();
    await demo.getByRole('option', { name: 'Last 7 days' }).click();
    await expect(log.getByRole('button', { name: 'Date: Last 7 days' })).toBeVisible();
  });

  test('a long description change is a two-line diff that opens on request', async ({ demo }) => {
    await demo.goto('/#/activity');
    const more = demo.getByRole('button', { name: 'Show 30 more' });
    const diff = demo.locator('.act-diff:has(.act-more)').first();
    for (let i = 0; i < 4 && !(await diff.count()); i += 1) { await more.click(); await demo.waitForTimeout(300); }
    await expect(diff.locator('.act-diffline.del')).toBeVisible();
    await expect(diff.locator('.act-diffline.add mark')).toBeVisible();
    const text = diff.locator('.act-diffline.add .act-difftext');
    const closed = (await text.boundingBox())!.height;
    await diff.getByRole('button', { name: 'Show more' }).click();
    await expect(diff.getByRole('button', { name: 'Show less' })).toBeVisible();
    expect((await text.boundingBox())!.height).toBeGreaterThanOrEqual(closed);
  });
});
