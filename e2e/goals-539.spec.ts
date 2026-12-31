import { expect, test } from './demo';
import type { Page } from '@playwright/test';

const shots = process.env.GOAL_SHOTS;
const shot = async (page: Page, name: string) => { if (shots) { await page.waitForTimeout(350); await page.screenshot({ path: `${shots}/${name}.png` }); } };
const go = async (page: Page, hash: string) => { await page.evaluate((to) => { window.location.hash = to; }, hash); };
const view = (page: Page) => page.locator('.screen.active .goals');

async function create(page: Page, name: string, projects: string[]) {
  await view(page).getByRole('button', { name: 'New goal' }).click();
  const sheet = page.getByRole('dialog', { name: 'New goal' });
  await sheet.getByRole('textbox', { name: 'Title' }).fill(name);
  await page.keyboard.press('Enter');
  for (const project of projects) {
    await sheet.getByRole('searchbox').fill(project);
    await sheet.getByRole('checkbox', { name: project }).first().click();
  }
  await expect(sheet.locator('.goal-foot small')).toContainText(projects.length ? /tasks? left, and future ones/ : 'You can add more later');
  await shot(page, `sheet-${name.length}`);
  await sheet.getByRole('button', { name: 'Create goal' }).click();
  // The list stays in front, with the new goal in it.
  await expect(view(page).locator('.goal-card', { hasText: name })).toBeVisible();
}
const open = (page: Page, name: string) => view(page).locator('.goal-card', { hasText: name }).click();
const back = (page: Page) => view(page).locator('.goal-back').click();

test('#539 a goal is created, followed, achieved, reopened and deleted', async ({ demo: page }) => {
  await page.getByRole('button', { name: 'Goals', exact: true }).click();
  await expect(view(page).getByRole('heading', { name: 'What’s your first goal?' })).toBeVisible();
  await shot(page, 'empty');
  await go(page, '#/project/site');
  await expect(page.locator('.screen.active h1').first()).not.toHaveText('Goals');
  const name = (await page.locator('.screen.active h1').first().innerText()).trim();
  await go(page, '#/goals');
  await create(page, 'Launch the new website', [name]);
  await open(page, 'Launch the new website');
  await expect(view(page).locator('[data-task-id]').first()).toBeVisible();
  await view(page).getByRole('button', { name: '1 project' }).hover();
  await expect(view(page).locator('.goal-links .popover')).toContainText(name);
  await shot(page, 'detail');
  await page.mouse.move(5, 5);
  const done = view(page).locator('.goal-progress strong').first();
  const before = Number((await done.innerText()).split(' ')[0]);
  await view(page).locator('[data-task-id]').first().getByRole('checkbox').first().click();
  await expect(done).toHaveText(new RegExp(`^${before + 1} of`));
  await back(page);
  await create(page, 'Read twelve novels', []);
  await expect(view(page).locator('.goal-card')).toHaveCount(2);
  await view(page).locator('.goal-card', { hasText: 'Read twelve' }).click();
  await view(page).getByRole('button', { name: 'Manage' }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await view(page).locator('.goal-card', { hasText: 'Launch the new' }).click();
  await view(page).getByRole('button', { name: 'Manage' }).click();
  await shot(page, 'manage');
  await page.getByRole('button', { name: 'Mark as achieved' }).click();
  await expect(view(page).locator('details', { hasText: 'Achieved' }).locator('.goal-card')).toContainText('Launch the new website');
  await shot(page, 'list');
  await view(page).locator('.goal-card', { hasText: 'Launch the new' }).click();
  await view(page).getByRole('button', { name: 'Manage' }).click();
  await page.getByRole('button', { name: 'Reopen' }).click();
  await expect(view(page).locator('.goal-card[data-state=active]')).toContainText('Launch the new website');
  await view(page).locator('.goal-card', { hasText: 'Read twelve' }).click();
  await view(page).getByRole('button', { name: 'Manage' }).click();
  await page.getByRole('button', { name: 'Delete goal' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(view(page).locator('.goal-card')).toHaveCount(1);
});

test('#539 a sixth goal waits for one to be paused', async ({ demo: page }) => {
  await go(page, '#/goals');
  for (const name of ['One', 'Two', 'Three', 'Four', 'Five']) await create(page, name, []);
  await expect(view(page).getByText('Five goals in progress.')).toBeVisible();
  await expect(view(page).getByRole('button', { name: 'New goal' })).toBeDisabled();
});

test('#539 a task joins a goal from its panel, its menu and the composer', async ({ demo: page }) => {
  await go(page, '#/goals');
  await create(page, 'Tidy the house', []);
  await go(page, '#/today');
  const row = page.locator('.screen.active [data-task-id]').first();
  await row.locator('.ttitle').first().click();
  const field = page.locator('[data-prop=goal]');
  await expect(field).toBeVisible();
  await field.getByRole('button', { name: 'Goal' }).click();
  await page.getByRole('option', { name: 'Tidy the house' }).click();
  await expect(field).toContainText('Tidy the house');
  await shot(page, 'task');
  await page.keyboard.press('Escape');
  await page.locator('.screen.active [data-task-id]').first().click({ button: 'right' });
  await page.getByRole('button', { name: 'Add to a goal' }).click();
  await expect(page.getByRole('radio', { name: 'Tidy the house' })).toHaveAttribute('aria-checked', 'true');
  await shot(page, 'picker');
  await page.keyboard.press('Escape');
  await page.keyboard.press('q');
  const composer = page.getByRole('dialog', { name: 'Add task' });
  await composer.locator('[contenteditable], textarea, input').first().click();
  await page.keyboard.type('Paint the kitchen');
  await composer.getByRole('button', { name: 'Goal' }).click();
  await page.getByRole('option', { name: 'Tidy the house' }).click();
  await shot(page, 'composer');
  await composer.getByRole('button', { name: 'Add task' }).last().click();
  await go(page, '#/goals');
  await view(page).locator('.goal-card').click();
  await expect(view(page).locator('[data-task-id]', { hasText: 'Paint the kitchen' })).toBeVisible();
  await expect(view(page).getByRole('button', { name: '2 tasks', exact: true })).toBeVisible();
});

test('#539 the goal sheet fits a phone, in French', async ({ demo: page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.evaluate(() => { window.location.hash = '#/settings'; });
  await page.getByRole('button', { name: /^(Language|Langue)$/ }).click();
  await page.getByRole('option', { name: 'Français' }).click();
  await go(page, '#/goals');
  await view(page).getByRole('button', { name: 'Nouvel objectif' }).click();
  await page.getByRole('textbox', { name: 'Titre' }).fill('Publier mon portfolio');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('checkbox').nth(1).click();
  await expect(page.getByRole('button', { name: 'Créer l’objectif' })).toBeInViewport({ ratio: 1 });
  await shot(page, 'phone-sheet');
  await page.getByRole('button', { name: 'Créer l’objectif' }).click();
  await open(page, 'Publier mon portfolio');
  await expect(view(page).locator('.goal-progress')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await shot(page, 'phone-detail');
  await back(page);
  await shot(page, 'phone-list');
});

test('#539 a goal takes a date with its year, and a subtask', async ({ demo: page }) => {
  const [parent, child] = await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((entry) => entry.name).find((name) => /\/src\/store\/store\.ts(?:\?|$)/.test(name));
    if (!url) return [];
    const { useStore } = await import(url);
    const { snapshot } = useStore.getState();
    const base = (Object.values(snapshot.items) as Array<Record<string, unknown>>).find((item) => !item.parent_id && !item.checked)!;
    const child = { ...base, id: 'goal-child', parent_id: base.id, content: 'Pick the **cover** photo', due: null, labels: [] };
    useStore.setState({ snapshot: { ...snapshot, items: { ...snapshot.items, 'goal-child': child } } });
    return [base.id, child.id] as string[];
  });
  test.skip(!parent, 'Needs the source modules: PLAYWRIGHT_DEV=1');
  await go(page, '#/goals');
  await view(page).getByRole('button', { name: 'New goal' }).click();
  const sheet = page.getByRole('dialog', { name: 'New goal' });
  await sheet.getByRole('textbox', { name: 'Title' }).fill('Publish my portfolio');
  await sheet.locator('.pjrow button').first().click();
  const date = page.getByRole('dialog', { name: 'Target date' }).locator('input').first();
  await date.fill('31 dec 28');
  await date.press('Enter');
  await expect(sheet.locator('.pjrow')).toContainText('2028');
  await sheet.getByRole('button', { name: 'Continue' }).click();
  await sheet.getByRole('button', { name: /^Tasks/ }).click();
  await sheet.getByRole('searchbox').fill('cover photo');
  await sheet.getByRole('checkbox', { name: /Pick the cover photo/ }).click();
  await sheet.getByRole('button', { name: 'Create goal' }).click();
  await open(page, 'Publish my portfolio');
  await expect(view(page).locator(`[data-task-id="${child}"]`)).toBeVisible();
});
