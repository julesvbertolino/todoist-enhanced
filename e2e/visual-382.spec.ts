import { test as base, expect, type Page } from '@playwright/test';
import { go, rows } from './demo';

/*
 * The safety net of #382: what the main screens look like, pixel for pixel,
 * in light, dark and black (AMOLED), on a desktop and on a phone.
 *
 * Run it before a change to the stylesheets and again after: anything that
 * moved is a regression unless the change meant it. It is not part of the
 * usual run, because a capture depends on the machine's fonts and browser:
 * the references are made and compared on the same machine.
 *
 *   VISUAL=1 npx playwright test e2e/visual-382.spec.ts --update-snapshots   (before)
 *   VISUAL=1 npx playwright test e2e/visual-382.spec.ts                      (after)
 */
base.skip(process.env.VISUAL !== '1', 'Visual references: run with VISUAL=1 on one machine, before and after a CSS change');

/** A Wednesday morning, so the demo's dates, and every capture, are the same on each run. */
const NOW = new Date('2026-12-09T09:30:00');

const test = base.extend<{ demo: Page }>({
  demo: async ({ page }, use) => {
    await page.clock.setFixedTime(NOW);
    await page.addInitScript(() => {
      localStorage.setItem('skipSetup', '1');
      localStorage.setItem('e2eLegacyDemo', '1');
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Explore with demo data' }).click();
    await expect(rows(page).first()).toBeVisible();
    await use(page);
  },
});
test.use({ timezoneId: 'Europe/Paris', locale: 'en-US' });

type Theme = 'light' | 'dark' | 'amoled';
const THEMES: Theme[] = ['light', 'dark', 'amoled'];

const paint = (page: Page, theme: Theme) => page.evaluate((value) => {
  const root = document.documentElement;
  root.dataset.theme = value === 'light' ? 'light' : 'dark';
  if (value === 'amoled') root.dataset.dark = 'amoled';
  else delete root.dataset.dark;
}, theme);

const shot = async (page: Page, name: string) => {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(250);
  await expect(page).toHaveScreenshot(`${name}.png`, { animations: 'disabled', caret: 'hide', maxDiffPixels: 0 });
};

/** Opens Display on the page in front and picks a layout. */
const layout = async (page: Page, name: string) => {
  const active = page.locator('.screen.active');
  await active.getByRole('button', { name: /^Display(?: \d+)?$/ }).click();
  await page.getByRole('dialog', { name: 'Display', exact: true }).getByRole('button', { name, exact: true }).click();
  await page.keyboard.press('Escape');
};

/** Every scene, drawn from a fresh demo: a page, a layout, or something open on top. */
const SCENES: Array<[string, (page: Page) => Promise<void>]> = [
  ['week', (page) => go(page, '#/week')],
  ['today', (page) => go(page, '#/today')],
  ['inbox', (page) => go(page, '#/inbox')],
  ['upcoming', (page) => go(page, '#/upcoming')],
  ['project', (page) => go(page, '#/project/site')],
  ['board', async (page) => { await go(page, '#/project/site'); await layout(page, 'Board'); }],
  ['calendar', async (page) => { await go(page, '#/project/site'); await layout(page, 'Calendar'); }],
  ['timeline', async (page) => { await go(page, '#/upcoming'); await layout(page, 'Timeline'); }],
  ['review', (page) => go(page, '#/review')],
  ['insights', (page) => go(page, '#/insights')],
  ['settings', (page) => go(page, '#/settings')],
  ['display-panel', async (page) => {
    await go(page, '#/week');
    await page.locator('.screen.active').getByRole('button', { name: /^Display(?: \d+)?$/ }).click();
  }],
  ['row-menu', async (page) => {
    await go(page, '#/inbox');
    await rows(page).first().click({ button: 'right' });
    await expect(page.getByRole('menu').last()).toBeVisible();
  }],
  ['task-detail', async (page) => {
    await go(page, '#/inbox');
    await rows(page).first().locator('.ttitle').click();
    await expect(page.getByRole('dialog', { name: 'Task' })).toBeVisible();
  }],
  ['composer', async (page) => {
    await go(page, '#/inbox');
    await page.keyboard.press('q');
    await expect(page.getByRole('dialog', { name: 'Add task', exact: true })).toBeVisible();
  }],
  ['pomodoro', async (page) => {
    await go(page, '#/inbox');
    await rows(page).first().locator('.ttitle').click();
    const detail = page.getByRole('dialog').filter({ has: page.locator('.pomo-control') });
    await detail.locator('.pomo-main').click();
    if (!await page.locator('.pomo-fs').isVisible()) await detail.locator('.pomo-pause').last().click();
    await expect(page.locator('.pomo-fs')).toBeVisible();
    await page.locator('.pomo-fs header button').focus();
  }],
];

for (const [device, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(device, () => {
    test.use({ viewport, ...(device === 'phone' ? { hasTouch: true, isMobile: true } : {}) });
    for (const [scene, open] of SCENES) {
      test(scene, async ({ demo: page }) => {
        await open(page);
        for (const theme of THEMES) {
          await paint(page, theme);
          await shot(page, `${device}-${scene}-${theme}`);
        }
      });
    }
  });
}
