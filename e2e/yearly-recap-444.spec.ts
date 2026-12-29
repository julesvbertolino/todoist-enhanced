import { test, expect, go } from './demo';
import { readFileSync } from 'node:fs';

/* The version just shipped, so the What's new window stays shut (src/app-info.ts cannot be imported here). */
const { version: VERSION } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

test('opens the yearly story, navigates, exports an image, and can be reopened', async ({ demo: page }) => {
  // Outside 7 December to 7 January the dashboard keeps its plain button.
  await page.clock.setFixedTime(new Date('2027-03-15T12:00:00Z'));
  await go(page, '#/insights');
  await page.locator('.screen.active').getByRole('button', { name: 'Yearly recap' }).click();
  const story = page.getByRole('dialog', { name: 'Yearly recap' });
  const summary = story.locator('.yearly-sr-only');
  await expect(summary).toHaveText(/^Your \d{4} in tasks\.$/);
  // No header, no year picker, no preview sentence: only a cross to close.
  await expect(story.getByLabel('Year')).toHaveCount(0);
  await expect(story.getByRole('heading', { name: 'Your year in Todoist' })).toHaveCount(0);
  await expect(story.getByRole('button', { name: 'Close' })).toBeVisible();
  await expect(story.getByRole('button', { name: 'Close' })).toHaveText('');
  // The cover is the accent colour.
  await expect(story.locator('.yearly-recap')).toHaveAttribute('data-cover', 'true');
  const width = await story.locator('.yearly-recap').evaluate((node) => node.getBoundingClientRect().width);
  expect(width).toBeGreaterThan(900);
  await story.getByRole('button', { name: 'Next' }).click();
  await expect(summary).toContainText('tasks');
  await story.getByRole('button', { name: 'Previous' }).click();
  await expect(summary).toHaveText(/in tasks\./);
  // Arrow keys move through the story too.
  await page.keyboard.press('ArrowRight');
  await expect(story.locator('.yearly-progress span.active')).toHaveCount(2);
  while (await story.getByRole('button', { name: 'Next' }).isVisible()) {
    await story.getByRole('button', { name: 'Next' }).click();
  }
  await expect(summary).toContainText('at a glance');
  const download = page.waitForEvent('download');
  await story.getByRole('button', { name: 'Save image' }).click();
  expect((await download).suggestedFilename()).toMatch(/^todoist-\d{4}\.png$/);
  await story.getByRole('button', { name: 'Done' }).click();
  await expect(story).toHaveCount(0);
  await page.locator('.screen.active').getByRole('button', { name: 'Yearly recap' }).click();
  await expect(summary).toHaveText(/in tasks\./);
  await story.getByRole('button', { name: 'Close' }).click();
  await expect(story).toHaveCount(0);
});

test('January announcement reads no history until opened and stays dismissed', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-05T12:00:00Z'));
  const user = { id: 'recap-account', full_name: 'Test User', inbox_project_id: 'inbox', is_premium: true, karma: 1000 };
  const marker = 'Enhanced for Todoist · settings (edited by the app, please leave as is)';
  let content = `${marker}\n\n${JSON.stringify({ onboarded: true, setupDone: true, estimateStorage: 'tag', pomodoroAsked: true, seenVersion: VERSION, recapChoiceSeen: true })}`;
  let historyRequests = 0;
  const historyStarts: number[] = [];
  let releaseHistory: (() => void) | undefined;
  let holdHistory = false;
  const historyGate = new Promise<void>((resolve) => { releaseHistory = resolve; });
  const note = () => ({ id: 'settings', project_id: 'inbox', item_id: null, content, posted_at: '2026-01-01T00:00:00Z', posted_uid: user.id, is_deleted: false, file_attachment: null });
  await page.addInitScript(() => { localStorage.setItem('tde.token', 'test_token_not_a_real_credential'); localStorage.setItem('onboarded', JSON.stringify(['recap-account'])); });
  await page.route('https://api.todoist.com/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/sync')) {
      const form = new URLSearchParams(route.request().postData() ?? '');
      const commands = JSON.parse(form.get('commands') ?? '[]') as Array<{ uuid: string; type: string; args: { content?: string } }>;
      for (const command of commands) if (command.type === 'note_update' && command.args.content) content = command.args.content;
      await route.fulfill({ json: { sync_token: 'sync-token', full_sync: true, user, project_notes: [note()], projects: [{ id: 'inbox', name: 'Inbox', inbox_project: true, color: 'grey', child_order: 1 }], items: [], sections: [], labels: [], filters: [], workspaces: [], sync_status: Object.fromEntries(commands.map((command) => [command.uuid, 'ok'])) } });
      return;
    }
    if (url.pathname.endsWith('/comments')) { await route.fulfill({ json: { results: [note()], next_cursor: null } }); return; }
    if (url.pathname.includes('/tasks/completed')) {
      historyRequests += 1;
      if (url.pathname.endsWith('/stats')) { await route.fulfill({ json: {} }); return; }
      if (url.pathname.endsWith('/by_completion_date')) {
        const since = Date.parse(url.searchParams.get('since') ?? '');
        historyStarts.push(since);
        const until = Date.parse(url.searchParams.get('until') ?? '');
        if (holdHistory && since < Date.parse('2027-01-01T00:00:00Z')) await historyGate;
        const completedAt = Date.parse('2026-02-01T12:00:00Z');
        await route.fulfill({ json: { items: since <= completedAt && until >= completedAt ? [{ id: 't', user_id: user.id, completed_by_uid: user.id, project_id: 'inbox', section_id: null, content: 'Done', added_at: '2026-01-01T12:00:00Z', completed_at: '2026-02-01T12:00:00Z', priority: 1, labels: [] }] : [], next_cursor: null } }); return;
      }
      await route.fulfill({ json: { items: [] } }); return;
    }
    await route.fulfill({ json: { results: [], items: [], next_cursor: null } });
  });
  await page.goto('/');
  const banner = page.getByRole('complementary', { name: 'Yearly recap' });
  await expect(banner).toBeVisible();
  expect(historyRequests).toBe(0);
  await banner.getByRole('button', { name: 'Dismiss' }).click();
  await expect(banner).toHaveCount(0);
  await expect.poll(() => content).toContain('"seenYearlyRecap":2026');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'My week', exact: true })).toBeVisible();
  await expect(banner).toHaveCount(0);
  await go(page, '#/insights');
  holdHistory = true;
  await page.locator('.screen.active').getByRole('button', { name: 'Watch again' }).click();
  const story = page.getByRole('dialog', { name: 'Yearly recap' });
  await expect(story.getByRole('heading', { name: 'Preparing your recap' })).toBeVisible();
  await expect(story.getByText('Your tasks of the year')).toBeVisible();
  // Nothing is ticked, and the bar does not move, before anything has been read.
  expect(await story.locator('.yearly-loading-chapters .done').count()).toBe(0);
  await expect(story.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  const requestsWhileLoading = historyRequests;
  releaseHistory!();
  await expect(story.locator('.yearly-sr-only')).toHaveText('Your 2026 in tasks.', { timeout: 15_000 });
  await story.getByRole('button', { name: 'Next' }).click();
  await expect(story.locator('.yearly-sr-only')).toContainText('1 task');
  expect(historyRequests).toBeGreaterThan(requestsWhileLoading - 1);
  // Only the year and the one before it are ever asked for, in a bounded number of requests.
  expect(Math.min(...historyStarts)).toBeGreaterThanOrEqual(Date.parse('2024-12-30T00:00:00Z'));
  expect(Math.max(...historyStarts)).toBeLessThan(Date.parse('2027-01-01T00:00:00Z'));
  expect(historyRequests).toBeLessThanOrEqual(40);
  const settled = historyRequests;
  await page.waitForTimeout(1500);
  expect(historyRequests).toBe(settled);
  await story.getByRole('button', { name: 'Close' }).click();
  await go(page, '#/settings');
  await page.getByRole('switch', { name: 'Yearly recap' }).click();
  await expect.poll(() => content).toContain('"yearlyRecap":false');
  await page.clock.setFixedTime(new Date('2028-01-05T12:00:00Z'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expect(banner).toHaveCount(0);
});

test('story navigation remains reachable on a phone', async ({ demo: page }) => {
  // Outside 7 December to 7 January the dashboard keeps its plain button.
  await page.clock.setFixedTime(new Date('2027-03-15T12:00:00Z'));
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '#/insights');
  await page.locator('.screen.active').getByRole('button', { name: 'Yearly recap' }).click();
  const story = page.getByRole('dialog', { name: 'Yearly recap' });
  await expect(story.locator('.yearly-sr-only')).toHaveText(/in tasks\./);
  const next = story.getByRole('button', { name: 'Next' });
  const box = await next.boundingBox();
  expect(box && box.y + box.height).toBeLessThanOrEqual(844);
  await next.click();
  await expect(story.locator('.yearly-progress span.active')).toHaveCount(2);
  while (await next.isVisible()) {
    const position = await next.boundingBox();
    expect(position && position.y + position.height).toBeLessThanOrEqual(844);
    await next.click();
  }
  await expect(story.getByRole('button', { name: 'Save image' })).toBeVisible();
  const stage = await story.locator('.yearly-stage').boundingBox();
  expect(stage && stage.x >= 0 && stage.x + stage.width <= 390).toBe(true);
  await story.getByRole('button', { name: 'Close' }).click();
  await expect(story).toHaveCount(0);
});
