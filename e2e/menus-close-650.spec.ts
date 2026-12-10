import { test, expect, go } from './demo';
import type { Page } from '@playwright/test';

/**
 * #650: a menu closes when the press lands anywhere outside it. Table cells
 * stop `mousedown` so a press on them never opens the task; that also kept
 * every menu listening for `mousedown` on the document from hearing it.
 */

async function openTable(page: Page) {
  await go(page, '#/project/site');
  await page.getByRole('button', { name: 'Display', exact: true }).click();
  await page.locator('.display-modes').getByRole('button', { name: 'Table', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.task-table')).toBeVisible();
  await expect(page.locator('.displaypanel')).toHaveCount(0);
}

const tableRow = (page: Page, n = 0) => page.locator('.screen.active .task-table .task[data-task-id]').nth(n);

/** A press on the blank end of a table cell, low and on the left, clear of every menu. */
async function pressCellBlank(page: Page, column: string, n = 4) {
  const box = (await tableRow(page, n).locator(`.table-${column}`).boundingBox())!;
  await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
}

const openers: Record<string, { open: (page: Page) => Promise<void>; panel: string }> = {
  'the right-click menu': {
    open: (page) => tableRow(page).locator('.ttitle').click({ button: 'right' }),
    panel: '.rowmenu',
  },
  "a section's … menu": {
    open: (page) => page.locator('.screen.active .ghead').first().getByRole('button', { name: 'Section actions' }).click(),
    panel: '.sectionmenu',
  },
  'Display': {
    open: (page) => page.getByRole('button', { name: 'Display', exact: true }).click(),
    panel: '.displaypanel',
  },
  'the Pomodoro shortcut': {
    open: async (page) => {
      // The first press starts a session; the timer it turns into opens the popover.
      await page.locator('.screen.active .pomo-control .pomo-main').click();
      const popover = page.locator('.pomo-popover');
      if (!(await popover.isVisible())) await page.locator('.screen.active').getByRole('button', { name: 'Pomodoro session' }).click();
    },
    panel: '.pomo-popover',
  },
  "the project's … menu": {
    open: (page) => page.locator('.screen.active').getByRole('button', { name: 'Project actions' }).click(),
    panel: '.projectmenu',
  },
};

for (const [name, { open, panel }] of Object.entries(openers)) {
  test(`#650 table: ${name} closes on a press in a table cell`, async ({ demo: page }) => {
    await openTable(page);
    await open(page);
    await expect(page.locator(panel).first()).toBeVisible();
    await pressCellBlank(page, 'date');
    await expect(page.locator(panel)).toHaveCount(0);
    // The cell still keeps the press to itself: the task does not open.
    await expect(page.locator('.overlay.open')).toHaveCount(0);
  });
}

test('#650 table: a press on a cell picker closes the menu and opens the picker', async ({ demo: page }) => {
  await openTable(page);
  await tableRow(page).locator('.ttitle').click({ button: 'right' });
  await expect(page.locator('.rowmenu')).toBeVisible();
  await tableRow(page, 4).getByRole('button', { name: 'Priority' }).click();
  await expect(page.locator('.rowmenu')).toHaveCount(0);
  await expect(page.locator('.fselect-list, .popover.listbox').first()).toBeVisible();
});

test("#650 list: a row's … menu closes on a press on the sidebar", async ({ demo: page }) => {
  const first = page.locator('.screen.active [data-task-id]').nth(1);
  await first.hover();
  await first.locator('.row-more').click();
  await expect(page.locator('.rowmenu')).toBeVisible();
  await page.mouse.click(130, 480);
  await expect(page.locator('.rowmenu')).toHaveCount(0);
});

test('#650 Display: its own button still toggles it, and a choice in a list inside keeps it open', async ({ demo: page }) => {
  await go(page, '#/project/site');
  const display = page.getByRole('button', { name: 'Display', exact: true });
  await display.click();
  await expect(page.locator('.displaypanel')).toBeVisible();
  await display.click();
  await expect(page.locator('.displaypanel')).toHaveCount(0);
  await display.click();
  await page.locator('.displaypanel .fselect-face').first().click();
  const list = page.locator('.fselect-list, .popover.listbox').first();
  await expect(list).toBeVisible();
  await list.getByRole('option').nth(1).click();
  await expect(page.locator('.displaypanel')).toBeVisible();
  // And a press on the sidebar's empty space closes it.
  await page.mouse.click(130, 480);
  await expect(page.locator('.displaypanel')).toHaveCount(0);
});
