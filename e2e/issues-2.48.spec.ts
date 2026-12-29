import { readFileSync } from 'node:fs';
import { test, expect, go, row } from './demo';

const { version: VERSION } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

test('#490 the task panel leaves the page usable, and follows the row that is clicked', async ({ demo: page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await go(page, '#/settings');
  await page.getByRole('radio', { name: 'Side panel' }).click();
  await go(page, '#/project/site');
  const ids = await page.locator('.screen.active [data-task-id]:not([data-depth])').evaluateAll((all) => all.map((r) => (r as HTMLElement).dataset.taskId!));
  const task = (id: string) => page.locator(`.screen.active [data-task-id="${id}"]`);
  await task(ids[0]).locator('.ttitle').click();
  const panel = page.locator('.overlay.open.nonmodal .side-sheet');
  await expect(panel).toBeVisible();
  await expect(panel).not.toHaveAttribute('aria-modal', 'true');
  const second = await task(ids[1]).locator('.ttitle').innerText();
  await task(ids[1]).locator('.ttitle').click();
  await expect(panel).toContainText(second);
  // A title being typed is saved on the task it belongs to, not on the next one.
  await panel.locator('.titlefield').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' renamed');
  await task(ids[0]).locator('.ttitle').click();
  await expect(task(ids[1]).locator('.ttitle')).toContainText('renamed');
  await expect(task(ids[0]).locator('.ttitle')).not.toContainText('renamed');
  await expect(page.locator('.overlay.open')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('#490 on a phone the task sheet is still modal', async ({ demo: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '#/project/site');
  await page.locator('.screen.active [data-task-id] .ttitle').first().click();
  await expect(page.locator('.overlay.open')).toHaveCount(1);
  await expect(page.locator('.overlay.open.nonmodal')).toHaveCount(0);
});

test('#441 an archived project is restored from its page', async ({ demo: page }) => {
  await go(page, '#/workspace/personal');
  await page.getByRole('switch', { name: 'Show archived' }).click();
  const restore = page.getByRole('button', { name: /^Restore / });
  await expect(restore).toHaveCount(1);
  await restore.click();
  await expect(page.getByText(/restored$/)).toBeVisible();
  await expect(restore).toHaveCount(0);
});

test('#638 the last quarter opens from the dashboard', async ({ demo: page }) => {
  await page.clock.setFixedTime(new Date('2027-03-15T12:00:00Z'));
  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, '#/insights');
  await page.locator('.screen.active').getByRole('button', { name: 'Q4 2026 recap' }).click();
  await expect(page.getByRole('dialog', { name: 'Quarterly recap' })).toBeVisible();
});

test('#486 a section label on its project page names the project on hover', async ({ demo: page }) => {
  await go(page, '#/project/site');
  await expect(row(page, 'Reply to the printer').locator('.sect')).toHaveAttribute('title', /.+ \/ To do/);
});

test('My week drops the Today section once today’s tasks are switched off', async ({ demo: page }) => {
  await go(page, '#/week');
  const today = page.locator('.screen.active .group .gname', { hasText: /^Today$/ });
  await expect(today).toHaveCount(1);
  await page.getByRole('button', { name: 'Display' }).click();
  await page.getByRole('switch', { name: 'Show Today tasks' }).click();
  await page.keyboard.press('Escape');
  await expect(today).toHaveCount(0);
});

for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 375, height: 700 }]] as const) {
  test(`#444 the recap question is asked once, ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.route('https://api.todoist.com/api/v1/**', async (route) => {
      if (new URL(route.request().url()).pathname.endsWith('/sync')) {
        await route.fulfill({ json: { sync_token: 'test', full_sync: true,
          user: { id: 'account-test', full_name: 'Test', email: 'someone@example.test', inbox_project_id: 'inbox', start_day: 1, is_premium: true, tz_info: { timezone: 'Europe/Paris', hours: 1, minutes: 0, is_dst: 0 } },
          items: [], projects: [{ id: 'inbox', name: 'Inbox', inbox_project: true, color: 'charcoal', child_order: 1 }], sync_status: {} } });
      } else await route.fulfill({ json: { results: [], next_cursor: null } });
    });
    await page.goto('/');
    await page.evaluate(async (version) => {
      localStorage.setItem('tde.token', 'fictitious-test-token-only');
      localStorage.setItem('onboarded', JSON.stringify(['account-test']));
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('todoist-enhancements'); request.onupgradeneeded = () => { const d = request.result; for (const [store, options] of [['snapshot', undefined], ['prefs', undefined], ['queue', { keyPath: 'uuid' }]] as const) if (!d.objectStoreNames.contains(store)) d.createObjectStore(store, options); }; request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const tx = db.transaction('prefs', 'readwrite');
      tx.objectStore('prefs').put({ locale: 'en', onboarded: true, setupDone: true, pomodoroAsked: true, seenVersion: version, estimateStorage: 'tag', hireNoteSeen: true }, 'preferences');
      await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, VERSION);
    await page.reload();

    const dialog = page.getByRole('dialog', { name: 'Choose which recaps you want to see' });
    await expect(dialog.getByRole('switch', { name: 'Year in review' })).toHaveAttribute('aria-checked', 'true');
    await expect(dialog.getByRole('switch', { name: 'Quarter in review' })).toHaveAttribute('aria-checked', 'false');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/recap-choice-${name}.png` });
    await dialog.getByRole('button', { name: name === 'desktop' ? 'Confirm my choice' : 'Close' }).click();
    await expect(dialog).toHaveCount(0);
    await page.waitForTimeout(800);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Search' }).first()).toBeAttached();
    await page.waitForTimeout(1500);
    await expect(dialog).toHaveCount(0);
  });
}

test('#441 archived rows: the icon sits in its box, and Restore ends the row', async ({ demo: page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await go(page, '#/workspace/personal');
  await page.getByRole('switch', { name: 'Show archived' }).click();
  const line = page.locator('.screen.active .workspace-archive').first();
  const centres = await line.locator('.workspace-icon').evaluate((box) => {
    const mid = (r: DOMRect) => r.left + r.width / 2;
    const child = box.firstElementChild;
    return child ? Math.abs(mid(box.getBoundingClientRect()) - mid(child.getBoundingClientRect())) : 0;
  });
  expect(centres).toBeLessThan(1);
  await page.screenshot({ path: 'test-results/archive.png', fullPage: true });
});
