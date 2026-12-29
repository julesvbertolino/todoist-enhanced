import { test, expect, go } from './demo';
import type { Page } from '@playwright/test';

async function createTag(page: Page, name: string) {
  await go(page, '#/labels');
  await page.locator('.screen.active').getByRole('button', { name: 'New tag' }).click();
  const sheet = page.getByRole('dialog', { name: 'New tag' });
  await sheet.getByRole('textbox', { name: 'Tag name' }).fill(name);
  await sheet.getByRole('button', { name: 'Create tag' }).click();
  await expect(page.locator('.screen.active .tagcard').filter({ hasText: name })).toBeVisible();
}


test('section actions are available in list, table and board', async ({ demo: page }) => {
  await go(page, '#/project/site');
  const screen = page.locator('.screen.active');
  await expect(screen.getByRole('button', { name: 'Section actions' }).first()).toBeVisible();
  for (const mode of ['Table', 'Board']) {
    await screen.getByRole('button', { name: 'Display', exact: true }).click();
    await screen.getByRole('button', { name: mode, exact: true }).click();
    await page.keyboard.press('Escape');
    await screen.getByRole('button', { name: 'Section actions' }).first().click();
    await expect(page.getByRole('menuitem', { name: /Delete section/ })).toBeVisible();
    await page.keyboard.press('Escape');
  }
});

test('comment editor expands, caps its height and Escape cancels', async ({ demo: page }) => {
  await go(page, '#/inbox');
  await page.locator('.screen.active [data-task-id] .ttitle').first().click();
  const dialog = page.getByRole('dialog', { name: 'Task', exact: true });
  await dialog.getByPlaceholder('Comment').fill(Array.from({length: 20}, (_, i) => `Line ${i}`).join('\n'));
  await dialog.getByRole('button', { name: 'Send' }).click();
  const comment = dialog.locator('.comment', {hasText: 'Line 19'});
  await comment.hover();
  await comment.getByRole('button', {name: 'Comment actions'}).click();
  await page.getByRole('menuitem', { name: 'Edit comment' }).click();
  const field = dialog.getByRole('textbox', {name: 'Edit comment'});
  await expect(field).toBeVisible();
  const height = await field.evaluate(el => ({client: el.clientHeight, scroll: el.scrollHeight}));
  expect(height.client).toBeGreaterThan(120);
  expect(height.scroll).toBeGreaterThan(height.client);
  await field.fill('Changed');
  await field.press('Escape');
  await expect(comment).toContainText('Line 19');
});

test('board section drag changes the order and survives switching view', async ({ demo: page }) => {
  await go(page, '#/project/site');
  const screen = page.locator('.screen.active');
  await screen.getByRole('button', { name: 'Display', exact: true }).click();
  await screen.getByRole('button', { name: 'Board', exact: true }).click();
  await page.keyboard.press('Escape');
  const columns = screen.locator('.col:has(.chead[aria-label])');
  const names = await columns.locator('.chead-title .gnamewrap').allTextContents();
  expect(names.length).toBeGreaterThan(1);
  const source = await columns.first().locator('.chead').boundingBox();
  const target = await columns.nth(1).boundingBox();
  await page.mouse.move(source!.x + source!.width - 48, source!.y + source!.height / 2);
  await page.mouse.down();
  await page.mouse.move(target!.x + target!.width * .8, target!.y + 20, {steps: 15});
  await expect(columns.first()).toHaveClass(/section-carrying/);
  const placeholder = screen.locator('.board-section-placeholder');
  await expect(placeholder).toBeVisible();
  await expect.poll(async () => Math.abs((await placeholder.boundingBox())!.x - target!.x)).toBeLessThan(3);
  await expect(columns.nth(1)).toHaveClass(/section-shifting/);
  await expect.poll(() => columns.nth(1).evaluate((el) => getComputedStyle(el).transform)).not.toBe('matrix(1, 0, 0, 1, 0, 0)');
  await page.mouse.up();
  await expect(screen.locator('.board-section-placeholder')).toHaveCount(0);
  await expect(columns.first().locator('.chead-title')).toContainText(names[1]);
  await page.waitForTimeout(150);
  await screen.getByRole('button', { name: 'Display', exact: true }).click();
  await screen.getByRole('button', { name: 'List', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(screen.locator('.group .gnamefield').first()).toHaveValue(names[1]);
});

test('tag page can favourite and edit a tag', async ({ demo: page }) => {
  await createTag(page, 'test-tag');
  const card = page.locator('.screen.active .tagcard').filter({hasText: 'test-tag'});
  const name = await card.locator('.tagcard-text strong').innerText();
  await card.locator('.tagcard-open').click();
  const screen = page.locator('.screen.active');
  const star = screen.locator('.ptitle .tagcard-star');
  const previous = await star.getAttribute('aria-pressed');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', previous === 'true' ? 'false' : 'true');
  await screen.getByRole('button', {name: 'Tag actions'}).click();
  await page.getByRole('menuitemradio', {name: 'Edit tag'}).click();
  const sheet = page.getByRole('dialog', {name: 'Edit tag'});
  const input = sheet.getByRole('textbox', {name: 'Tag name'});
  await input.fill(`${name}-updated`);
  await sheet.getByRole('button', {name: 'Save'}).click();
  await expect(screen.locator('.ptitle input')).toHaveValue(`${name}-updated`);
});

test('description headings retain their size when editing', async ({ demo: page }) => {
  await go(page, '#/inbox');
  const row = page.locator('.screen.active [data-task-id]').first();
  await row.locator('.ttitle').click();
  const dialog = page.getByRole('dialog', {name:'Task', exact:true});
  await dialog.locator('.descview').click();
  const editor = dialog.locator('.descedit .cm-content');
  await expect(editor).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '# Heading\n\nA paragraph\n\n## Subheading\n\nAnother paragraph');
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await dialog.locator('.titleactions .primary').click();
  const heading = dialog.locator('.descview h3');
  await expect(heading).toHaveText('Heading');
  const before = await heading.evaluate(el => getComputedStyle(el).fontSize);
  const readHeight = await dialog.locator('.descview').evaluate(el => el.getBoundingClientRect().height);
  await heading.click();
  const editHeading = dialog.locator('.descedit .md-h1');
  await expect(editHeading).toBeVisible();
  await expect(editHeading).toHaveCSS('font-size', before);
  const editHeight = await dialog.locator('.descedit .cm-content').evaluate(el => el.getBoundingClientRect().height);
  expect(Math.abs(readHeight - editHeight)).toBeLessThan(2);
});

test('reply preserves a draft and stores a real mention', async ({ demo: page }) => {
  test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Controlled collaborator fixture uses the development store');
  await go(page, '#/project/site');
  await page.locator('.screen.active [data-task-id] .ttitle').first().click();
  const dialog = page.getByRole('dialog', {name: 'Task', exact: true});
  const field = dialog.getByPlaceholder('Comment');
  await field.fill('A comment from Alex');
  await dialog.getByRole('button', {name: 'Send'}).click();
  await page.evaluate(() => {
    type Note = {id: string; content: string; posted_uid: string};
    type Snapshot = {notes: Record<string, Note>};
    const store = (window as unknown as {__store: {getState(): {snapshot: Snapshot}; setState(patch: {snapshot: Snapshot}): void}}).__store;
    const snapshot = store.getState().snapshot;
    const entry = Object.values(snapshot.notes).find(n => n.content === 'A comment from Alex')!;
    store.setState({snapshot: {...snapshot, notes: {...snapshot.notes, [entry.id]: {...entry, posted_uid: 'demo-alex'}}}});
  });
  await field.fill('Existing draft');
  const comment = dialog.locator('.comment', {hasText: 'A comment from Alex'});
  await comment.hover();
  await comment.getByRole('button', {name: 'Reply'}).click();
  await expect(field).toHaveValue('@Alex Martin Existing draft');
  await expect(field).toBeFocused();
  await dialog.getByRole('button', {name: 'Send'}).click();
  await expect(dialog.locator('.comment .mention', {hasText: '@Alex Martin'})).toBeVisible();
  const saved = await page.evaluate(() => {
    const store = (window as unknown as {__store: {getState(): {snapshot: {notes: Record<string, {content: string}>}}}}).__store;
    return Object.values(store.getState().snapshot.notes).some(n => n.content.includes('[Alex Martin](todoist-mention://demo-alex) Existing draft'));
  });
  expect(saved).toBe(true);
});

test('pasting twenty tasks closes before a delayed sync completes', async ({ demo: page }) => {
  test.skip(process.env.PLAYWRIGHT_DEV !== '1', 'Controlled delayed sync uses the development store');
  await go(page, '#/inbox');
  await page.evaluate(() => {
    type Create = (...args: never[]) => Promise<boolean>;
    const store = (window as unknown as {__store: {getState(): {createTasks: Create}; setState(patch: {createTasks: Create}): void}}).__store;
    const original = store.getState().createTasks;
    store.setState({createTasks: (...args: never[]) => {
      const result = original(...args);
      return new Promise<boolean>((resolve) => { window.setTimeout(() => void result.then(resolve), 3000); });
    }});
  });
  await page.keyboard.press('q');
  await page.locator('.composer-name').focus();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', Array.from({length: 20}, (_, i) => `Paste task ${i}`).join('\n'));
    document.activeElement?.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true}));
  });
  await page.getByRole('button', {name:'Create 20 tasks'}).click();
  await expect(page.locator('.composerbox')).toHaveCount(0, {timeout: 1000});
  await expect(page.locator('.screen.active .ttitle', {hasText: 'Paste task'})).toHaveCount(20);
  await page.keyboard.press('q');
  const next = page.locator('.composer-name');
  await expect(next).toBeEditable({timeout: 1000});
  await next.fill('After the batch');
  await next.press('Enter');
  await expect(page.locator('.screen.active .ttitle', {hasText: 'After the batch'})).toHaveCount(1, {timeout: 1000});
  await expect(page.locator('.screen.active .ttitle', {hasText: 'Paste task'})).toHaveCount(20);
});

test('table section headings align with the checkbox column', async ({ demo: page }) => {
  await go(page, '#/project/site');
  const screen = page.locator('.screen.active');
  await screen.getByRole('button', {name:'Display', exact:true}).click();
  await screen.getByRole('button', {name:'Table', exact:true}).click();
  await page.keyboard.press('Escape');
  const section = screen.locator('.task-table .group').filter({has: page.locator('[data-section-name]')}).filter({has:page.locator('[data-task-id]')}).first();
  const title = await section.locator('[data-section-name]').first().boundingBox();
  const task = await section.locator('.task .check').first().boundingBox();
  expect(Math.abs(title!.x - task!.x)).toBeLessThan(5);
});

test('deleting a board section keeps its tasks in the project', async ({ demo: page }) => {
  await go(page, '#/project/site');
  const screen = page.locator('.screen.active');
  await screen.getByRole('button', {name:'Display', exact:true}).click();
  await screen.getByRole('button', {name:'Board', exact:true}).click();
  await page.keyboard.press('Escape');
  const section = screen.locator('.col:has(.chead[aria-label])').filter({has:page.locator('[data-task-id]')}).first();
  const title = await section.locator('.gnamewrap').innerText();
  const task = await section.locator('.ttitle').first().innerText();
  await section.getByRole('button', {name:'Section actions'}).click();
  await page.getByRole('menuitem', {name:'Delete section'}).click();
  const confirmation = page.getByRole('dialog', {name:'Delete this section?'});
  await expect(confirmation).toContainText('stay in the project');
  await confirmation.getByRole('button', {name:'Delete section'}).click();
  await expect(screen.locator('.col .gnamewrap', {hasText:title})).toHaveCount(0);
  await expect(screen.locator('.ttitle', {hasText:task})).toBeVisible();
});

test('table sections have a visible working caret and nearby menu', async ({demo: page}) => {
 await go(page,'#/project/site'); const screen=page.locator('.screen.active');
 await screen.getByRole('button',{name:'Display',exact:true}).click(); await screen.getByRole('button',{name:'Table',exact:true}).click(); await page.keyboard.press('Escape');
 const group=screen.locator('.task-table .group').filter({has:page.locator('[data-section-name]')}).filter({has:page.locator('[data-task-id]')}).first();
 const sectionId=await group.locator('[data-section-name]').first().getAttribute('data-section-name');
 const stable=screen.locator('.task-table .group').filter({has:page.locator(`[data-section-name="${sectionId}"]`)});
 const caret=stable.getByRole('button',{name:'Collapse the section'}); await expect(caret).toBeVisible();
 const menu=group.getByRole('button',{name:'Section actions'}); const head=await group.locator('.gtoggle').boundingBox(); const more=await menu.boundingBox();
 expect(more!.x-(head!.x+head!.width)).toBeLessThan(12);
 await caret.click(); await expect(stable.locator('[data-task-id]')).toHaveCount(0);
 await stable.getByRole('button',{name:'Expand the section'}).click(); await expect(stable.locator('[data-task-id]').first()).toBeVisible();
});

test('tag favourite star is next to the name', async ({demo: page}) => {
 await createTag(page, 'status'); await page.locator('.screen.active .tagcard').filter({hasText:'status'}).locator('.tagcard-open').click();
 const title=page.locator('.screen.active .ptitle'); const input=title.locator('input'); const star=title.locator('.tagcard-star');
 const textWidth=await input.evaluate((el:HTMLInputElement) => {const canvas=document.createElement('canvas');const ctx=canvas.getContext('2d')!;const css=getComputedStyle(el);ctx.font=`${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;return ctx.measureText(el.value).width;});
 const box=await input.boundingBox(); const starBox=await star.boundingBox();
 expect(box!.width-textWidth).toBeLessThan(20); expect(starBox!.x-(box!.x+box!.width)).toBeLessThan(8);
});

test('board section drag previews its destination and Escape restores the original order', async ({ demo: page }) => {
  await go(page, '#/project/site');
  const screen = page.locator('.screen.active');
  await screen.getByRole('button', { name: 'Display', exact: true }).click();
  await screen.getByRole('button', { name: 'Board', exact: true }).click();
  await page.keyboard.press('Escape');
  const columns = screen.locator('.col:has(.chead[aria-label])');
  const names = await columns.locator('.chead-title .gnamewrap').allTextContents();
  const originalColumn = await columns.nth(1).boundingBox();
  const source = await columns.nth(1).locator('.chead').boundingBox();
  const target = await columns.first().boundingBox();
  await page.mouse.move(source!.x + source!.width - 48, source!.y + source!.height / 2);
  await page.mouse.down();
  await page.mouse.move(source!.x + source!.width - 40, source!.y + source!.height / 2, {steps: 3});
  const placeholder = screen.locator('.board-section-placeholder');
  await expect(placeholder).toBeVisible();
  await expect.poll(async () => Math.abs((await placeholder.boundingBox())!.x - originalColumn!.x)).toBeLessThan(3);
  await page.mouse.move(target!.x + target!.width * .2, target!.y + 20, { steps: 15 });
  await expect(columns.nth(1)).toHaveClass(/section-carrying/);
  await expect.poll(() => columns.first().evaluate((el) => getComputedStyle(el).transform)).not.toBe('matrix(1, 0, 0, 1, 0, 0)');
  await expect(screen.locator('.board-section-placeholder')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(screen.locator('.board-section-placeholder')).toHaveCount(0);
  await expect(columns.locator('.chead-title .gnamewrap')).toHaveText(names);
  await expect(columns.nth(1)).not.toHaveClass(/section-carrying/);
});

test('board preview follows the destination and returns home when the pointer comes back', async ({ demo: page }) => {
  await page.setViewportSize({width: 1600, height: 900});
  await go(page, '#/project/site');
  const screen = page.locator('.screen.active');
  await screen.getByRole('button', {name:'Display', exact:true}).click();
  await screen.getByRole('button', {name:'Board', exact:true}).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const columns = screen.locator('.col:has(.chead[aria-label])');
  const names = await columns.locator('.chead-title .gnamewrap').allTextContents();
  expect(names.length).toBeGreaterThanOrEqual(3);
  const first = (await columns.first().boundingBox())!;
  const second = (await columns.nth(1).boundingBox())!;
  const third = (await columns.nth(2).boundingBox())!;
  const header = (await columns.nth(1).locator('.chead').boundingBox())!;
  const placeholder = screen.locator('.board-section-placeholder');
  await page.mouse.move(header.x + header.width - 45, header.y + 12);
  await page.mouse.down();
  await page.mouse.move(header.x + header.width - 35, header.y + 12, {steps: 3});
  await expect(placeholder).toBeVisible();
  await expect.poll(async () => Math.abs((await placeholder.boundingBox())!.x - second.x)).toBeLessThan(3);
  await page.mouse.move(third.x + third.width * .8, third.y + 20, {steps: 12});
  await expect.poll(async () => Math.abs((await placeholder.boundingBox())!.x - third.x)).toBeLessThan(3);
  await page.mouse.move(second.x + second.width * .5, second.y + 20, {steps: 12});
  await expect.poll(async () => Math.abs((await placeholder.boundingBox())!.x - second.x)).toBeLessThan(3);
  await page.mouse.move(first.x + first.width * .2, first.y + 20, {steps: 12});
  await expect.poll(async () => Math.abs((await placeholder.boundingBox())!.x - first.x)).toBeLessThan(3);
  await page.mouse.up();
  await expect(columns.first().locator('.chead-title')).toContainText(names[1]);
});
