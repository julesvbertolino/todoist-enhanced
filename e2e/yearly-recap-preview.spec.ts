import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

/* The version just shipped, so the What's new window stays shut (src/app-info.ts cannot be imported here). */
const { version: VERSION } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

// These two only make sense in a build made with VITE_RECAP_PREVIEW=1 (the isolated preview that blocks every write, dev server only: PLAYWRIGHT_DEV=1).
// The normal build writes settings, as it should, so the usual CI run skips them.
test.skip(process.env.VITE_RECAP_PREVIEW !== '1', 'needs a build made with VITE_RECAP_PREVIEW=1');

test('isolated recap preview never writes account preferences', async ({ page }) => {
  const user = { id: 'preview-account', full_name: 'Preview User', inbox_project_id: 'inbox', is_premium: true, karma: 1000 };
  const marker = 'Enhanced for Todoist · settings (edited by the app, please leave as is)';
  const content = `${marker}\n\n${JSON.stringify({ onboarded: true, setupDone: true, estimateStorage: 'tag', pomodoroAsked: true, seenVersion: VERSION })}`;
  const note = { id: 'settings', project_id: 'inbox', item_id: null, content, posted_at: '2026-01-01T00:00:00Z', posted_uid: user.id, is_deleted: false, file_attachment: null };
  const commands: string[] = [];
  await page.addInitScript(() => { localStorage.setItem('tde.token', 'test_token_not_a_real_credential'); localStorage.setItem('onboarded', JSON.stringify(['preview-account'])); });
  await page.route('https://api.todoist.com/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/sync')) {
      const form = new URLSearchParams(route.request().postData() ?? '');
      const sent = JSON.parse(form.get('commands') ?? '[]') as Array<{ uuid: string; type: string }>;
      commands.push(...sent.map((command) => command.type));
      await route.fulfill({ json: { sync_token: 'sync-token', full_sync: true, user, project_notes: [note], projects: [{ id: 'inbox', name: 'Inbox', inbox_project: true, color: 'grey', child_order: 1 }], items: [], sections: [], labels: [], filters: [], workspaces: [], sync_status: Object.fromEntries(sent.map((command) => [command.uuid, 'ok'])) } }); return;
    }
    if (url.pathname.endsWith('/comments')) { await route.fulfill({ json: { results: [note], next_cursor: null } }); return; }
    await route.fulfill({ json: { results: [], items: [], next_cursor: null } });
  });
  await page.goto('/#/settings');
  const toggle = page.getByRole('switch', { name: 'Yearly recap' });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await page.waitForTimeout(1000); // exceeds the preferences write debounce
  expect(commands.filter((type) => type.startsWith('note_'))).toEqual([]);
});

test('opening the recap in the isolated preview reads only the year and the year before, and sends no change', async ({ page }) => {
  const user = { id: 'preview-account', full_name: 'Preview User', inbox_project_id: 'inbox', is_premium: true, karma: 1000 };
  const marker = 'Enhanced for Todoist · settings (edited by the app, please leave as is)';
  const content = `${marker}\n\n${JSON.stringify({ onboarded: true, setupDone: true, estimateStorage: 'tag', pomodoroAsked: true, seenVersion: VERSION })}`;
  const note = { id: 'settings', project_id: 'inbox', item_id: null, content, posted_at: '2026-01-01T00:00:00Z', posted_uid: user.id, is_deleted: false, file_attachment: null };
  const commands: string[] = [];
  const writes: string[] = [];
  const starts: number[] = [];
  let history = 0;
  await page.addInitScript(() => { localStorage.setItem('tde.token', 'test_token_not_a_real_credential'); localStorage.setItem('onboarded', JSON.stringify(['preview-account'])); });
  await page.route('https://api.todoist.com/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/sync')) {
      const form = new URLSearchParams(request.postData() ?? '');
      const sent = JSON.parse(form.get('commands') ?? '[]') as Array<{ uuid: string; type: string }>;
      commands.push(...sent.map((command) => command.type));
      await route.fulfill({ json: { sync_token: 'sync-token', full_sync: true, user, project_notes: [note], projects: [{ id: 'inbox', name: 'Inbox', inbox_project: true, color: 'grey', child_order: 1 }], items: [], sections: [], labels: [], filters: [], workspaces: [], sync_status: {} } }); return;
    }
    if (url.pathname.includes('/tasks/completed')) {
      history += 1;
      if (url.pathname.endsWith('/by_completion_date')) starts.push(Date.parse(url.searchParams.get('since') ?? ''));
      await route.fulfill({ json: url.pathname.endsWith('/stats') ? {} : { items: [], next_cursor: null } }); return;
    }
    if (url.pathname.endsWith('/comments')) { await route.fulfill({ json: { results: [note], next_cursor: null } }); return; }
    if (request.method() !== 'GET') writes.push(`${request.method()} ${url.pathname}`);
    await route.fulfill({ json: { results: [], items: [], next_cursor: null } });
  });
  await page.goto('/#/insights');
  await page.locator('.screen.active').getByRole('button', { name: 'See it' }).click();
  const story = page.getByRole('dialog', { name: 'Yearly recap' });
  await expect(story.getByRole('heading', { name: 'No completed tasks found' })).toBeVisible({ timeout: 15_000 });
  const year = new Date().getFullYear();
  expect(Math.min(...starts)).toBeGreaterThanOrEqual(Date.UTC(year - 1, 0, 1) - 86_400_000 * 2);
  expect(history).toBeLessThanOrEqual(40);
  const settled = history;
  await page.waitForTimeout(1500);
  expect(history).toBe(settled);
  expect(commands.filter((type) => type.startsWith('note_') || type.startsWith('item_'))).toEqual([]);
  expect(writes).toEqual([]);
});
