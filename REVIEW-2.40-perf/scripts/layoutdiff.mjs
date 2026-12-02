/* eslint-disable */
// node layoutdiff.mjs <distA> <distB> : compares geometry of rows in several views, idle and hovered
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
const [A, B] = process.argv.slice(2);
const servers = [spawn('npx', ['vite', 'preview', '--outDir', A, '--port', '4401', '--strictPort'], { stdio: 'ignore' }), spawn('npx', ['vite', 'preview', '--outDir', B, '--port', '4402', '--strictPort'], { stdio: 'ignore' })];
await new Promise((r) => setTimeout(r, 3000));
const b = await chromium.launch();
const views = ['#/week', '#/today', '#/month', '#/someday', '#/upcoming', '#/inbox', '#/project/home', '#/project/studio', '#/matrix', '#/review'];
async function grab(port, viewport, prefs) {
  const page = await b.newPage({ viewport, locale: 'en-US' });
  await page.addInitScript(() => { localStorage.setItem('skipSetup', '1'); });
  await page.goto(`http://localhost:${port}/`); await page.getByRole('button', { name: 'Explore with demo data' }).click();
  await page.locator('.screen.active [data-task-id]').first().waitFor();
  if (prefs) { await page.evaluate((p) => window.__store.getState().setPrefs(p), prefs); }
  const out = {};
  for (const v of views) {
    await page.evaluate((h) => { location.hash = h; }, v); await page.waitForTimeout(900);
    await page.mouse.move(2, 890);
    await page.waitForTimeout(200);
    const shot = () => page.evaluate(() => [...document.querySelectorAll('.screen.active .task, .screen.active .ttitle, .screen.active .trow-actions, .screen.active .trow-actions > button, .screen.active .meta, .screen.active .drag')].map((e) => { const r = e.getBoundingClientRect(); return `${e.className.toString().slice(0, 20)} ${[r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10).join(',')}`; }));
    out[v] = { idle: await shot() };
    const row = page.locator('.screen.active .task').nth(1);
    if (await row.count()) { await row.hover(); await page.waitForTimeout(250); out[v].hover = await shot(); out[v].icons = await row.evaluate((el) => [...el.querySelectorAll('.trow-actions button, .drag')].map((x) => `${x.className}:${x.querySelectorAll('svg').length}:${getComputedStyle(x).visibility}/${getComputedStyle(x).opacity}`)); }
  }
  await page.close(); return out;
}
for (const [name, viewport, prefs] of [['desktop', { width: 1440, height: 900 }, null], ['desktop compact', { width: 1280, height: 800 }, { density: 'compact' }], ['phone', { width: 390, height: 844 }, null]]) {
  const a = await grab(4401, viewport, prefs); const c = await grab(4402, viewport, prefs);
  for (const v of views) {
    for (const k of ['idle', 'hover']) { const x = a[v]?.[k] ?? [], y = c[v]?.[k] ?? []; const diff = x.filter((e, i) => e !== y[i]); console.log(`${name} ${v} ${k}: ${x.length} vs ${y.length} boxes, ${diff.length} differ${diff.length ? ' e.g. ' + diff[0] + ' -> ' + y[x.indexOf(diff[0])] : ''}`); }
    if (JSON.stringify(a[v]?.icons) !== JSON.stringify(c[v]?.icons)) console.log(`  ICONS ${v}: ${JSON.stringify(a[v]?.icons)} -> ${JSON.stringify(c[v]?.icons)}`);
  }
}
await b.close(); servers.forEach((s) => s.kill());
