import { test, expect, go } from './demo';

test('comment markdown lists show their markers', async ({ demo: page }) => {
  await go(page, '#/inbox');
  await page.locator('.screen.active [data-task-id] .ttitle').first().click();
  const dialog = page.getByRole('dialog', { name: 'Task', exact: true });
  await dialog.getByPlaceholder('Comment').fill('- Apples\n- Pears\n\n1. One\n2. Two');
  await dialog.getByRole('button', { name: 'Send' }).click();
  const comment = dialog.locator('.comment .md', { hasText: 'Apples' });
  await expect(comment.locator('ul')).toHaveCSS('list-style-type', 'disc');
  await expect(comment.locator('ol')).toHaveCSS('list-style-type', 'decimal');
});

test('dark Matrix headings have readable contrast in both dark styles', async ({ demo: page }) => {
  await go(page, '#/settings');
  const settings = page.locator('.screen.active');
  await settings.getByRole('radio', { name: /^Dark$/ }).click();
  for (const style of ['Classic', 'AMOLED']) {
    if (style === 'AMOLED') await settings.getByRole('radio', { name: /AMOLED/ }).click();
    await go(page, '#/matrix');
    const headings = page.locator('.screen.active .quadrant:is(.urgent-important,.not-urgent-important,.urgent-not-important) .gname');
    await expect(headings).toHaveCount(3);
    const contrasts = await headings.evaluateAll((elements) => elements.map((el) => {
      const parse = (s: string) => s.match(/[\d.]+/g)!.slice(0, 3).map(Number);
      const luminance = (c: number[]) => c.map(x => { const y = x / 255; return y <= .04045 ? y / 12.92 : ((y + .055) / 1.055) ** 2.4; }).reduce((v, x, i) => v + x * [0.2126, 0.7152, 0.0722][i], 0);
      const fg = luminance(parse(getComputedStyle(el).color));
      const bg = luminance(parse(getComputedStyle(el.closest('.quadrant')!).backgroundColor));
      return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
    }));
    for (const contrast of contrasts) expect(contrast).toBeGreaterThanOrEqual(4.5);
    await go(page, '#/settings');
  }
});

test('board section names show an editing cue and remain editable', async ({ demo: page }) => {
  await go(page, '#/project/site');
  await page.evaluate(() => (window as unknown as { __store: { getState: () => { setViewPrefs: (key: string, value: object) => void } } }).__store.getState().setViewPrefs('project:site', { mode: 'board', group: 'none' }));
  const board = page.locator('.screen.active .board');
  const name = board.locator('.chead-title .gnamewrap[role="button"]').first();
  await expect(name).toBeVisible();
  await name.hover();
  await expect(name).toHaveCSS('cursor', 'text');
  await expect(name).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const before = await name.boundingBox();
  const inset = await name.evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
  await name.click();
  const input = board.getByRole('textbox', { name: 'Section name' });
  await expect(input).toBeFocused();
  const after = await input.boundingBox();
  const inputInset = await input.evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
  expect(Math.abs((before!.x + inset) - (after!.x + inputInset))).toBeLessThan(1);
});

test('dark Add section text stays readable for each preset accent', async ({ demo: page }) => {
  await go(page, '#/settings');
  const settings = page.locator('.screen.active');
  await settings.getByRole('radio', { name: /^Dark$/ }).click();
  for (const style of ['Classic', 'AMOLED']) {
    if (style === 'AMOLED') await settings.getByRole('radio', { name: /AMOLED/ }).click();
    const choices = settings.locator('.accentchoice button[data-accent]:not(.custom)');
    const count = await choices.count();
    expect(count).toBeGreaterThan(5);
    for (let i = 0; i < count; i++) {
      await choices.nth(i).click();
      const ratio = await page.evaluate(() => {
        const el = document.createElement('span'); el.className = 'addsection-label'; document.body.append(el);
        const parse = (s: string) => s.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        const lum = (c: number[]) => c.map(x => { const y = x / 255; return y <= .04045 ? y / 12.92 : ((y + .055) / 1.055) ** 2.4; }).reduce((v, x, i) => v + x * [0.2126, 0.7152, 0.0722][i], 0);
        const fg = lum(parse(getComputedStyle(el).color));
        const bg = lum(parse(getComputedStyle(document.body).backgroundColor));
        el.remove(); return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
      });
      expect(ratio, `${style} accent ${i}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});
