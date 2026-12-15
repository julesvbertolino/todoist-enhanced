import { test, expect } from './demo';
import type { Page } from '@playwright/test';

/**
 * The "new version" card sits inside the sidebar, which on a coloured
 * background re-points the text tokens to white. The card is a surface of its
 * own (white, or dark), so it has to put them back: with a very dark custom
 * accent (#214c00) it was white on white.
 */
const ratio = (page: Page, selector: string) => page.evaluate((sel) => {
  const el = document.querySelector(sel) as HTMLElement;
  const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
  const lum = ([r, g, b]: number[]) => {
    const f = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  // The colour under the element: first ancestor with an opaque background.
  let bg = [255, 255, 255];
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const c = parse(getComputedStyle(n).backgroundColor);
    if (c.length >= 3 && (c[3] ?? 1) === 1) { bg = c; break; }
  }
  const [hi, lo] = [lum(parse(getComputedStyle(el).color)), lum(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}, selector);

for (const [theme, dark] of [['light', ''], ['dark', ''], ['dark', 'amoled']] as const) {
  test(`update card stays readable on a coloured background with #214c00 (${theme}${dark ? ' ' + dark : ''})`, async ({ demo: page }) => {
    test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Controlled store scenario');
    await page.evaluate(async ([th, dk]) => {
      const path = performance.getEntriesByType('resource').map((e) => e.name).find((u) => /\/src\/store\/store\.ts(?:\?|$)/.test(u)) ?? '/src/store/store.ts';
      const { useStore } = await import(path);
      useStore.getState().setPrefs({
        background: 'colored', accent: 'custom', accentCustom: '#214c00', theme: th, darkStyle: dk || 'default',
      });
    }, [theme, dark]);
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-background', 'colored');
    await expect(root).toHaveAttribute('data-theme', theme);
    await page.evaluate(() => (window as unknown as { __offerUpdate: () => void }).__offerUpdate());
    await expect(page.locator('.updatecard')).toBeVisible();
    for (const sel of ['.updatecard strong', '.updatecard p', '.updatecard-later', '.updatecard-apply']) {
      expect(await ratio(page, sel), sel).toBeGreaterThanOrEqual(4.5);
    }
    // Hovered, the button is still ink on a fill, not white on white.
    await page.locator('.updatecard-apply').hover();
    expect(await ratio(page, '.updatecard-apply'), 'hovered apply').toBeGreaterThanOrEqual(4.5);
  });
}
