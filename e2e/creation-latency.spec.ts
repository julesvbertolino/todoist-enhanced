import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('a late refusal leaves the next task intact and restores the rejected draft on reopening', async ({ page }) => {
  const user = { id: 'test', full_name: 'Test User', inbox_project_id: 'inbox', is_premium: true };
  const prefs = { onboarded: true, setupDone: true, estimateStorage: 'tag', seenVersion: version, pomodoroAsked: true, recapChoiceSeen: true };
  const note = { id: 'settings', project_id: 'inbox', item_id: null, posted_uid: user.id, posted_at: '2026-01-01T00:00:00Z',
    content: 'Enhanced for Todoist · settings (edited by the app, please leave as is)\n\n' + JSON.stringify(prefs) };
  await page.addInitScript(() => {
    localStorage.setItem('tde.token', 'fake-test-token');
    localStorage.setItem('onboarded', '["test"]');
  });
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const adds: string[] = [];
  await page.route('https://api.todoist.com/**', async route => {
    if (!route.request().url().endsWith('/sync')) {
      await route.fulfill({ json: { results: [note], next_cursor: null } });
      return;
    }
    const form = new URLSearchParams(route.request().postData() ?? '');
    const commands: Array<{ type: string; uuid: string; temp_id: string; args: { content: string } }> = JSON.parse(form.get('commands') ?? '[]');
    const add = commands.find(c => c.type === 'item_add');
    const refuse = add && adds.length === 0;
    if (add) adds.push(add.args.content);
    if (refuse) await blocked;
    await route.fulfill({ json: {
      sync_token: 'fixture', full_sync: !commands.length, user, project_notes: [note],
      projects: [{ id: 'inbox', name: 'Inbox', inbox_project: true, color: 'grey', child_order: 1 }],
      items: [], sections: [], labels: [], filters: [], workspaces: [],
      sync_status: Object.fromEntries(commands.map(c => [c.uuid, refuse ? { error: 'Forbidden' } : 'ok'])),
      temp_id_mapping: add && !refuse ? { [add.temp_id]: 'confirmed' } : {},
    } });
  });
  await page.goto('/#/inbox');
  const open = page.locator('button[aria-label="Add task"]').first();
  const field = page.locator('.composer-name');
  await open.click();
  await field.fill('First draft');
  await field.press('Enter');
  await expect(field).toHaveCount(0);
  await expect(page.locator('.screen.active .ttitle').filter({ hasText: 'First draft' })).toHaveCount(1);
  await open.click();
  await field.fill('Second draft');
  release();
  await expect(page.locator('.screen.active .ttitle').filter({ hasText: 'First draft' })).toHaveCount(0);
  await expect(field).toHaveValue('Second draft');
  await field.press('Enter');
  await expect(field).toHaveCount(0);
  await open.click();
  await expect(field).toHaveValue('First draft');
  await expect.poll(() => adds).toEqual(['First draft', 'Second draft']);
});
