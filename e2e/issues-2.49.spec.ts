import { test, expect, go, chooseLanguage } from './demo';
import type { Page } from '@playwright/test';

const name = (page: Page) => page.locator('.ast-session .pomo-fs-title');
const current = async (page: Page) => {
  const field = name(page);
  return (await field.inputValue().catch(() => field.innerText())).trim();
};

/** The demo's first section, the one its menu opens on. */
const group = (page: Page) => page.locator('.screen.active .gheadblock').filter({ has: page.getByRole('button', { name: 'Section actions' }) }).first();

async function describe(page: Page, text: string) {
  await group(page).getByRole('button', { name: 'Section actions' }).click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  await page.locator('.addsection-form').getByRole('textbox', { name: 'Description' }).fill(text);
}

test('#548 a section description is added, read on hover, kept on Escape and cleared', async ({ demo: page }) => {
  await go(page, '#/project/site');
  await describe(page, 'Two **ideas** to show on Friday');
  await page.keyboard.press('Enter');
  const line = group(page).locator('.ast-note .descview');
  await expect(line).toHaveText('Two ideas to show on Friday');
  // Short text is shown whole: nothing is cut while there is room.
  expect(await line.evaluate((node) => [node, ...Array.from(node.querySelectorAll('*'))].every((e) => e.scrollWidth <= e.clientWidth || getComputedStyle(e).display === 'inline'))).toBe(true);
  await line.hover();
  await expect(page.locator('.ast-hint')).toContainText('Friday');

  await line.click();
  await page.locator('textarea.ast-input').fill('Not this');
  await page.keyboard.press('Escape');
  await expect(line).toHaveText('Two ideas to show on Friday');

  await describe(page, '');
  await page.keyboard.press('Enter');
  await expect(line).toHaveCount(0);
});

test('#548 Edit changes the title and the description together, on a board too', async ({ demo: page }) => {
  await go(page, '#/project/site');
  await page.getByRole('button', { name: /^Display/ }).first().click();
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await page.keyboard.press('Escape');
  const board = page.locator('.screen.active .board');
  await board.getByRole('button', { name: 'Section actions' }).first().click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  const form = board.locator('.addsection-form');
  await form.getByRole('textbox', { name: 'Section name' }).fill('Up next');
  await form.getByRole('textbox', { name: 'Description' }).fill('This month');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toHaveCount(0);
  await expect(board.locator('.gnamewrap').first()).toHaveText('Up next');
  await expect(board.locator('.ast-note .descview').first()).toHaveText('This month');
});

test('#548 on a phone the description opens in a sheet', async ({ demo: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '#/project/site');
  await describe(page, 'Read me');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await group(page).locator('.ast-note .descview').click();
  await expect(page.locator('dialog.ast-sheet')).toContainText('Read me');
});

test('#538 the queue completes, skips, undoes and resumes', async ({ demo: page }) => {
  await go(page, '#/today');
  await page.getByRole('button', { name: 'Focus', exact: true }).click();
  const session = page.locator('dialog.ast-session');
  const left = session.locator('.ast-progress small');
  const first = await current(page);
  const before = await left.innerText();

  await page.keyboard.press('ArrowRight');
  await expect.poll(() => current(page)).not.toBe(first);
  await expect(left).toHaveText(before);
  await page.keyboard.press('z');
  await expect.poll(() => current(page)).toBe(first);

  await page.keyboard.press('e');
  await expect(left).not.toHaveText(before);
  await page.keyboard.press('z');
  await expect.poll(() => current(page)).toBe(first);
  await expect(left).toHaveText(before);

  await page.keyboard.press('Escape');
  await expect(session).toHaveCount(0);
  // The button keeps its name and says how many are left; another page has its own queue.
  await go(page, '#/week');
  await expect(page.locator('.screen.active').getByRole('button', { name: 'Focus', exact: true })).toBeVisible();
  await go(page, '#/today');
  await page.locator('.screen.active').getByRole('button', { name: /^Focus, \d+ of \d+ left$/ }).click();
  expect(await current(page)).toBe(first);
});

for (const route of ['inbox', 'week', 'someday', 'project/site', 'label/automation', 'matrix']) {
  test(`#538 Focus starts from the first task shown in ${route}`, async ({ demo: page }) => {
    await go(page, `#/${route}`);
    const shown = (await page.locator('.screen.active [data-task-id] .ttitle').first().innerText()).trim();
    await page.locator('.screen.active').getByRole('button', { name: 'Focus', exact: true }).click();
    expect(await current(page)).toBe(shown);
  });
}

test('#538 undo puts a completed repeating task back on its date', async ({ demo: page }) => {
  await go(page, '#/today');
  const repeating = page.locator('.screen.active [data-task-id]').filter({ has: page.locator('.repeatdot') }).first();
  const title = (await repeating.locator('.ttitle').innerText()).trim();
  await page.getByRole('button', { name: 'Focus', exact: true }).click();
  for (let i = 0; i < 40 && (await current(page)) !== title; i++) await page.keyboard.press('ArrowRight');
  expect(await current(page)).toBe(title);
  await page.keyboard.press('e');
  await page.keyboard.press('z');
  await expect.poll(() => current(page)).toBe(title);
  await page.keyboard.press('Escape');
  await expect(page.locator('.screen.active [data-task-id] .ttitle', { hasText: title }).first()).toBeVisible();
});

test('#538 #548 the new screens follow the chosen language', async ({ demo: page }) => {
  await go(page, '#/settings');
  await chooseLanguage(page, 'Nederlands');
  await go(page, '#/today');
  await page.locator('.screen.active .ast-launch').click();
  await expect(page.locator('dialog.ast-session')).toContainText('Overslaan');
  await expect(page.locator('dialog.ast-session')).not.toContainText(/Passer|Quitter|restantes/);
});

test('#548 a board without descriptions keeps its column totals', async ({ demo: page }) => {
  await go(page, '#/project/site');
  await page.getByRole('button', { name: /^Display/ }).first().click();
  await page.getByRole('button', { name: 'Board', exact: true }).or(page.getByRole('radio', { name: 'Board', exact: true })).first().click();
  await page.keyboard.press('Escape');
  const board = page.locator('.screen.active .board');
  await expect(board.locator('.ast-note .descview').first()).toBeVisible();
  for (let left = await board.locator('.ast-note .descview').count(); left > 0; left--) {
    await board.locator('.ast-note .descview').first().click();
    await page.locator('textarea.ast-input').fill('');
    await page.keyboard.press('Enter');
    await expect(board.locator('.ast-note .descview')).toHaveCount(left - 1);
  }
  await expect(board.locator('.chead-title small').filter({ hasText: /tasks? · / }).first()).toBeVisible();
  await expect(board.locator('.ast-count').first()).toBeHidden();
});

test('#548 the section form keeps its buttons in view in a table wider than the screen', async ({ demo: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '#/project/site');
  await page.locator('.screen.active .pactions').getByRole('button', { name: 'Display' }).click();
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.locator('.screen.active').getByRole('button', { name: 'Section actions' }).first().click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  await expect(page.locator('.addsection-form').getByRole('button', { name: 'Save' })).toBeInViewport({ ratio: 1 });
});

test('#538 a formatted title reads as formatted, and shows its marks only while edited', async ({ demo: page }) => {
  await page.locator('.screen.active [data-task-id] .ttitle').first().click();
  const panel = page.getByRole('dialog').first();
  const title = panel.locator('textarea, [contenteditable=true]').first();
  await title.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Review the **homepage** brief');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await page.locator('.screen.active .ast-launch').first().click();
  const shown = page.locator('.ast-session .pomo-fs-title');
  await expect(shown).toHaveText('Review the homepage brief');
  await expect(shown.locator('strong')).toHaveText('homepage');
  await shown.click();
  await expect(shown).toHaveValue('Review the **homepage** brief');
  await expect(shown).toBeFocused();
  await shown.press('Escape');
  await expect(shown).toHaveText('Review the homepage brief');
});
