import { test as base, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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
 *
 * A capture only sees what is drawn. With STYLE_DUMP=<folder>, each scene
 * also writes the computed style of every element, hidden ones included, so
 * two runs can be compared property by property (scripts/compare-styles.mjs).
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

/** The properties compared between two runs: everything that draws or places a box. */
const PROPERTIES = [
  'display', 'position', 'top', 'right', 'bottom', 'left', 'z-index', 'float', 'box-sizing',
  'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-top-style', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
  'outline-style', 'outline-width', 'outline-color', 'outline-offset',
  'color', 'background-color', 'background-image', 'box-shadow', 'opacity', 'visibility', 'filter', 'backdrop-filter',
  'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align',
  'text-decoration-line', 'text-transform', 'white-space', 'text-overflow', 'overflow-x', 'overflow-y',
  'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'justify-content', 'align-items', 'align-self',
  'gap', 'row-gap', 'column-gap', 'grid-template-columns', 'grid-template-rows', 'grid-column-start', 'grid-column-end', 'order',
  'transform', 'transition-property', 'transition-duration', 'animation-name', 'cursor', 'pointer-events',
  'fill', 'stroke', 'caret-color', 'accent-color', 'content', 'list-style-type', 'vertical-align', 'mix-blend-mode',
];

const dumpStyles = async (page: Page, name: string) => {
  const folder = process.env.STYLE_DUMP;
  if (!folder) return;
  const styles = await page.evaluate((properties) => {
    // A sheet still sliding in would read differently from one run to the next.
    for (const animation of document.getAnimations()) { try { animation.finish(); } catch { animation.cancel(); } }
    const out: Record<string, string> = {};
    const path = (node: Element): string => {
      const parts: string[] = [];
      for (let at: Element | null = node; at && at !== document.documentElement; at = at.parentElement) {
        const index = at.parentElement ? Array.prototype.indexOf.call(at.parentElement.children, at) : 0;
        parts.unshift(`${at.tagName.toLowerCase()}${at.classList.length ? `.${Array.from(at.classList).join('.')}` : ''}:${index}`);
      }
      return parts.join('>');
    };
    for (const node of [document.documentElement, ...Array.from(document.querySelectorAll('body *'))]) {
      if (node.closest('script, style, link, meta')) continue;
      for (const pseudo of [null, '::before', '::after']) {
        const style = getComputedStyle(node, pseudo);
        if (pseudo && (style.content === 'none' || style.content === 'normal')) continue;
        out[path(node) + (pseudo ?? '')] = properties.map((name) => style.getPropertyValue(name)).join('|');
      }
    }
    return out;
  }, PROPERTIES);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}.json`), JSON.stringify({ properties: PROPERTIES, styles }));
};

const shot = async (page: Page, name: string) => {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(250);
  await dumpStyles(page, name);
  await expect.soft(page).toHaveScreenshot(`${name}.png`, { animations: 'disabled', caret: 'hide', maxDiffPixels: 0 });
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
  ['table', async (page) => { await go(page, '#/project/site'); await layout(page, 'Table'); await page.mouse.move(0, 0); }],
  ['row-hover', async (page) => { await go(page, '#/inbox'); await rows(page).nth(1).hover(); }],
  ['row-focus', async (page) => { await go(page, '#/project/site'); await rows(page).first().focus(); await page.mouse.move(0, 0); }],
  ['board-hover', async (page) => { await go(page, '#/project/site'); await layout(page, 'Board'); await page.locator('.board .tcard, .board .task').first().hover(); }],
  ['board', async (page) => { await go(page, '#/project/site'); await layout(page, 'Board'); }],
  ['calendar', async (page) => { await go(page, '#/project/site'); await layout(page, 'Calendar'); }],
  ['timeline', async (page) => { await go(page, '#/upcoming'); await layout(page, 'Timeline'); }],
  ['matrix', async (page) => { await go(page, '#/matrix'); await page.mouse.move(0, 0); }],
  ['review', (page) => go(page, '#/review')],
  ['insights', (page) => go(page, '#/insights')],
  ['settings', (page) => go(page, '#/settings')],
  ['display-panel', async (page) => {
    await go(page, '#/week');
    await page.locator('.screen.active').getByRole('button', { name: /^Display(?: \d+)?$/ }).click();
  }],
  ['navigation', async (page) => {
    await go(page, '#/week');
    const open = page.getByRole('button', { name: /open navigation/i });
    if (await open.isVisible()) await open.click();
    await page.mouse.move(0, 0);
  }],
  ['date-picker', async (page) => {
    await go(page, '#/week');
    await page.keyboard.press('q');
    const composer = page.locator('.composerbox');
    await expect(composer).toBeVisible();
    await composer.locator('.datefield button').first().click();
    await expect(page.locator('.datepanel')).toBeVisible();
    await page.mouse.move(0, 0);
  }],
  ['repeat-dialog', async (page) => {
    await go(page, '#/week');
    await page.keyboard.press('q');
    const composer = page.locator('.composerbox');
    await expect(composer).toBeVisible();
    await composer.locator('.datefield button').first().click();
    const panel = page.locator('.datepanel');
    await panel.getByRole('button', { name: /^Repeat/ }).click();
    await panel.getByRole('button', { name: /Custom…/ }).click();
    await expect(page.locator('.repeatdialog')).toBeVisible();
    await page.mouse.move(0, 0);
  }],
  ['account-menu', async (page) => {
    await go(page, '#/week');
    const profile = page.locator('.sidebar .profile');
    if (await profile.isVisible()) await profile.click();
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
  ['description-editor', async (page) => {
    await go(page, '#/inbox');
    await rows(page).first().locator('.ttitle').click();
    const dialog = page.getByRole('dialog', { name: 'Task' });
    await dialog.locator('.descview').first().click();
    await expect(dialog.locator('.cm-content').first()).toBeVisible();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' **bold**');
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
