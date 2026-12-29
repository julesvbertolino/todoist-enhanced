import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

/* The version just shipped, so the What's new window stays shut (src/app-info.ts cannot be imported here). */
const { version: VERSION } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

/*
 * The recap of a real-looking account whose history holds a task deleted since
 * and tasks of a project archived since (2.46.1). The recap must open, count
 * them, name the archived project, and read its name once.
 */
test('a deleted task and an archived project neither break the recap nor fall out of it', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-05T12:00:00Z'));
  const user = { id: 'recap-account', full_name: 'Test User', inbox_project_id: 'inbox', is_premium: true, karma: 1000, joined_at: '2019-01-01T00:00:00.000000Z' };
  const marker = 'Enhanced for Todoist · settings (edited by the app, please leave as is)';
  const content = `${marker}\n\n${JSON.stringify({ onboarded: true, setupDone: true, estimateStorage: 'tag', pomodoroAsked: true, seenVersion: VERSION, recapChoiceSeen: true, seenYearlyRecap: 2026 })}`;
  const note = () => ({ id: 'settings', project_id: 'inbox', item_id: null, content, posted_at: '2026-01-01T00:00:00Z', posted_uid: user.id, is_deleted: false, file_attachment: null });
  let archivedReads = 0;
  // Three completions in an archived project, one of them of a task deleted since (no task details).
  const entries = ['2026-03-02T09:00:00Z', '2026-03-03T09:00:00Z', '2026-03-04T09:00:00Z'].map((at, i) => ({
    id: `c${i}`, task_id: `gone-${i}`, user_id: user.id, project_id: 'old', section_id: null, content: `Old task ${i}`, completed_at: at,
    item_object: i === 0 ? null : { priority: 1, labels: [], added_at: '2026-01-01T00:00:00Z', due: { is_recurring: true } },
  }));
  await page.addInitScript(() => { localStorage.setItem('tde.token', 'test_token_not_a_real_credential'); localStorage.setItem('onboarded', JSON.stringify(['recap-account'])); });
  await page.route('https://api.todoist.com/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/sync')) {
      await route.fulfill({ json: { sync_token: 'sync-token', full_sync: true, user, project_notes: [note()], projects: [{ id: 'inbox', name: 'Inbox', inbox_project: true, color: 'grey', child_order: 1 }], items: [], sections: [], labels: [], filters: [], workspaces: [], sync_status: {} } });
      return;
    }
    if (url.pathname.endsWith('/comments')) { await route.fulfill({ json: { results: [note()], next_cursor: null } }); return; }
    if (url.pathname.endsWith('/projects/archived')) {
      archivedReads += 1;
      await route.fulfill({ json: { results: [{ id: 'old', name: 'Old project', color: 'blue', child_order: 1 }], next_cursor: null } });
      return;
    }
    if (url.pathname.endsWith('/tasks/completed/stats')) { await route.fulfill({ json: {} }); return; }
    if (url.pathname.endsWith('/tasks/completed')) {
      const since = Date.parse(url.searchParams.get('since') ?? '');
      const until = Date.parse(url.searchParams.get('until') ?? '');
      const offset = Number(url.searchParams.get('offset') ?? 0);
      await route.fulfill({ json: { items: offset ? [] : entries.filter((entry) => Date.parse(entry.completed_at) >= since && Date.parse(entry.completed_at) < until) } });
      return;
    }
    await route.fulfill({ json: { results: [], items: [], next_cursor: null } });
  });
  await page.goto('/#/insights');
  await page.locator('.screen.active').getByRole('button', { name: /Yearly recap|Watch again/ }).first().click();
  const story = page.getByRole('dialog', { name: 'Yearly recap' });
  const summary = story.locator('.yearly-sr-only');
  await expect(summary).toHaveText('Your 2026 in tasks.', { timeout: 15_000 });
  await expect(story.getByRole('alert')).toHaveCount(0);
  await story.getByRole('button', { name: 'Next' }).click();
  await expect(summary).toContainText('3 tasks');
  const seen: string[] = [];
  while (await story.getByRole('button', { name: 'Next' }).isVisible()) {
    seen.push(await summary.innerText());
    await story.getByRole('button', { name: 'Next' }).click();
  }
  expect(seen.join('\n')).toContain('Old project was your biggest project');
  expect(archivedReads).toBe(1);
});
