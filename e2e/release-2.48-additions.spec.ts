import { test, expect, go, row } from './demo';
import type { Locator, Page } from '@playwright/test';

type Store = { getState: () => { snapshot: { items: Record<string, { id: string; content: string; labels: string[] }> }; setViewPrefs: (key: string, prefs: object) => void }; setState: (state: object) => void };
const PHONE = { width: 390, height: 844 };
const TASK = 'Rebuild the home page';

const labelsOf = (page: Page) => page.evaluate((title) => Object.values((window as unknown as { __store: Store }).__store.getState().snapshot.items)
  .find((item) => item.content === title)!.labels, TASK);

test.describe('the tag picker of the Table view (#704)', () => {
  test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Reads the store');
  let picker: Locator;
  test.beforeEach(async ({ demo: page }) => {
    await go(page, '#/project/site');
    await expect(row(page, TASK)).toBeVisible();
    await page.evaluate((title) => {
      const store = (window as unknown as { __store: Store }).__store;
      const state = store.getState();
      const item = Object.values(state.snapshot.items).find((entry) => entry.content === title)!;
      store.setState({ snapshot: { ...state.snapshot, items: { ...state.snapshot.items, [item.id]: { ...item, labels: ['est-15'] } } } });
      state.setViewPrefs('project:site', { mode: 'table', tableColumns: ['title', 'labels'] });
    }, TASK);
    await row(page, TASK).locator('.table-labels button').click();
    picker = page.getByRole('dialog', { name: 'Tags', exact: true });
    await expect(picker.getByRole('textbox', { name: 'Search' })).toBeFocused();
  });

  test('typing narrows the list, and Enter takes the match rather than creating a near-copy', async ({ demo: page }) => {
    const name = await picker.locator('.checkrow span').first().innerText();
    const search = picker.getByRole('textbox', { name: 'Search' });
    await search.fill(name.slice(0, 3));
    await expect(picker.locator('.checkrow').first()).toHaveClass(/active/);
    await search.press('Enter');
    await expect.poll(() => labelsOf(page)).toEqual(['est-15', name]);
    await search.press('Enter');
    await expect.poll(() => labelsOf(page)).toEqual(['est-15']);
  });

  test('it hangs from its cell', async ({ demo: page }) => {
    const cell = (await row(page, TASK).locator('.table-labels button').boundingBox())!;
    const box = (await picker.boundingBox())!;
    expect(Math.min(Math.abs(box.y - cell.y - cell.height), Math.abs(box.y + box.height - cell.y))).toBeLessThan(8);
  });

  test('an unknown name is created and put on the task, whose estimate stays', async ({ demo: page }) => {
    const search = picker.getByRole('textbox', { name: 'Search' });
    await search.fill('brand new');
    await expect(picker.getByRole('button', { name: 'Create “brand-new”' })).toBeVisible();
    await search.press('Enter');
    await expect.poll(() => labelsOf(page)).toEqual(['est-15', 'brand-new']);
    await expect(picker.getByRole('checkbox', { name: 'brand-new' })).toBeChecked();
    await search.press('Escape');
    await expect(picker).toHaveCount(0);
    await expect(row(page, TASK).locator('.table-labels')).toContainText('brand-new');
  });

  test('a press elsewhere in the table closes it', async ({ demo: page }) => {
    await page.locator('.screen.active .ptitle').click();
    await expect(picker).toHaveCount(0);
  });
});

test.describe('on a phone (#482)', () => {
  test.use({ viewport: PHONE, hasTouch: true });

  /** A finger's own gesture, which the browser may scroll with. */
  async function swipe(page: Page, x: number, y: number, dy: number, hold = 0) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    if (hold) await page.waitForTimeout(hold);
    for (let step = 1; step <= 8; step += 1) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dy * step) / 8 }] });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  async function openTask(page: Page) {
    await row(page, 'Check the quote before sending').locator('.ttitle').click();
    const sheet = page.locator('.sheet:has(> .detail-top)');
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(400); // The way in is an animation.
    return sheet;
  }

  test('Browse: rows are 44px, labels share one left edge and counts one right edge', async ({ demo: page }) => {
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const measured = await page.locator('.browse .sidebar-sheet').evaluate((sheet) => {
      const text = (el: Element) => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect(); };
      const rows = [...Array.from(sheet.querySelectorAll<HTMLElement>('.navitem'))];
      return {
        heights: [...new Set(rows.map((el) => Math.round(el.getBoundingClientRect().height)))],
        counts: [...new Set([...Array.from(sheet.querySelectorAll('.count'))].filter((el) => el.textContent).map((el) => Math.round(text(el).right)))],
        labels: [...new Set(rows.filter((el) => !el.style.paddingLeft && el.querySelector('.label')).map((el) => Math.round(text(el.querySelector('.label')!).left)))],
        bell: Math.round(sheet.querySelector('.bellbtn')!.getBoundingClientRect().width),
      };
    });
    expect(measured.heights).toEqual([44]);
    expect(measured.counts).toHaveLength(1);
    expect(measured.labels).toHaveLength(1);
    expect(measured.bell).toBe(44);
  });

  test('a task is put away from its header or its content, never by a long press or a scroll', async ({ demo: page }) => {
    let sheet = await openTask(page);
    await swipe(page, 200, 600, 220, 350);
    await expect(sheet).toBeVisible();
    await swipe(page, 200, 600, 220);
    await expect(sheet).toHaveCount(0);

    sheet = await openTask(page);
    await page.addStyleTag({ content: '.detail-body::after{content:"";order:99;flex:none;height:1500px}' });
    await sheet.locator('.detail-body').evaluate((body) => { body.scrollTop = 400; });
    await swipe(page, 200, 400, 200);
    await expect(sheet).toBeVisible();
    const crumb = (await sheet.locator('.crumb').boundingBox())!;
    await swipe(page, crumb.x + crumb.width - 20, crumb.y + crumb.height / 2, 240);
    await expect(sheet).toHaveCount(0);
  });

  test('a long project name is readable in full in an open task', async ({ demo: page }) => {
    const sheet = await openTask(page);
    const link = sheet.locator('.crumblink').first();
    await link.evaluate((el) => { el.lastChild!.textContent = 'Website redesign for the Northern Europe marketing team 2027'; });
    expect(await link.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= window.innerWidth)).toBe(true);
  });
});

test("What's New asks for its pictures with the text, and never before it opens (#710)", async ({ demo: page }) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.reload();
  await expect(page.locator('.screen.active [data-task-id]').first()).toBeVisible();
  const early = asked.filter((url) => /ChangelogPreview|changelog-[a-z-]+\.(svg|webp|png)/.test(url));
  expect(early).toEqual([]);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('enhanced:changelog')));
  const releases = page.locator('.whatsnew-release');
  await expect(releases.first().locator('img').first()).toHaveAttribute('loading', 'eager');
  await expect(releases.nth(1).locator('img').first()).toHaveAttribute('loading', 'lazy');
  await expect.poll(() => releases.first().locator('img').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test.describe('Display stays within reach while scrolling (#703)', () => {
  const display = (page: Page) => page.getByRole('button', { name: 'Display', exact: true });
  const scrollTo = (page: Page, top: number) => page.locator('.screen.active').evaluate((screen, y) => { screen.scrollTop = y; }, top);
  const pageHeight = (page: Page) => page.locator('.screen.active').evaluate((screen) => screen.scrollHeight);

  test('a compact bar takes over from the header, with the one Display button', async ({ demo: page }) => {
    await go(page, '#/upcoming');
    const height = await pageHeight(page);
    await scrollTo(page, 900);
    await expect(page.locator('.pagebar-in.on')).toContainText('Upcoming');
    await expect(page.locator('.pagebar-title svg')).toBeVisible();
    await expect(display(page)).toHaveCount(1);
    await expect(display(page)).toBeInViewport({ ratio: 1 });
    expect(await pageHeight(page)).toBe(height);
    await display(page).click();
    await expect(page.locator('.displaypanel')).toBeInViewport({ ratio: 1 });

    // The open panel is not closed by the header coming back; its button goes home afterwards.
    await scrollTo(page, 0);
    await expect(page.locator('.displaypanel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.phead .displaywrap')).toBeVisible();
    await expect(page.locator('.pagebar-in.on')).toHaveCount(0);
  });

  test('a table keeps its column names clear of the bar', async ({ demo: page }) => {
    test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Reads the store');
    await page.setViewportSize({ width: 1180, height: 560 });
    await go(page, '#/upcoming');
    await page.evaluate(() => (window as unknown as { __store: Store }).__store.getState().setViewPrefs('upcoming', { mode: 'table' }));
    await expect(page.locator('.table-scroll')).toBeVisible();
    await scrollTo(page, 9999);
    await page.waitForTimeout(200);
    await expect(page.locator('.pagebar-in.on')).toHaveCount(0);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE, hasTouch: true });

    test('Display alone joins the top bar', async ({ demo: page }) => {
      await go(page, '#/upcoming');
      await scrollTo(page, 900);
      await expect(page.locator('.mobile-top .displaywrap')).toBeVisible();
      await expect(page.locator('.mobile-top button:visible')).toHaveCount(3);
      const box = (await display(page).boundingBox())!;
      expect([box.width, box.height]).toEqual([44, 44]);
      await display(page).click();
      await page.getByRole('button', { name: 'Done' }).click();
      await scrollTo(page, 0);
      await expect(page.locator('.phead .displaywrap')).toBeVisible();
      await expect(page.locator('.mobile-top .displaywrap')).toHaveCount(0);
    });
  });
});
