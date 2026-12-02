import { test, expect, go, rows } from './demo';

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`description wrapping stays stable at ${viewport.width}px`, async ({ demo: page }) => {
    await page.setViewportSize(viewport);
    await go(page, '#/inbox');
    await rows(page).first().locator('.ttitle').click();
    const text = 'A long description with enough ordinary words to fill several lines and reveal when the text wraps differently after entering edit mode. '.repeat(24);
    await page.locator('.descview').click();
    await page.locator('.descedit .cm-content').fill(text);
    await page.locator('.titleactions .primary').click();
    const reader = page.locator('.descview');
    const metrics = async (selector: string) => page.locator(selector).evaluate(el => {
      const s = getComputedStyle(el); const r = el.getBoundingClientRect();
      return { width:r.width, left:r.left, height:r.height, font:s.font, spacing:s.letterSpacing, padding:s.padding, box:s.boxSizing, white:s.whiteSpace, word:s.wordSpacing, wrap:s.overflowWrap, kerning:s.fontKerning, weight:s.fontWeight, transform:s.transform };
    });
    const lineBreaks = (selector: string) => page.locator(selector).evaluate(el => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const lines: string[] = [];
      let previousTop: number | null = null;
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        for (let i = 0; i < node.length; i++) {
          const range = document.createRange(); range.setStart(node, i); range.setEnd(node, i + 1);
          const top = range.getBoundingClientRect().top;
          if (previousTop === null || Math.abs(top - previousTop) > 1) lines.push('');
          lines[lines.length - 1] += node.data[i]; previousTop = top;
        }
      }
      return lines;
    });
    const before = await metrics('.descview');
    const beforeLines = await lineBreaks('.descview');
    await reader.click();
    await expect(page.locator('.descedit .cm-content')).toBeVisible();
    const after = await metrics('.descedit .cm-content');
    expect(await lineBreaks('.descedit .cm-content')).toEqual(beforeLines);
    expect(Math.abs(after.width - before.width)).toBeLessThan(1);
    expect(Math.abs(after.height - before.height)).toBeLessThan(2);
  });
}
