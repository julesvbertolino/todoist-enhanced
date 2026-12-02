/* eslint-disable */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const [dist] = process.argv.slice(2);
const src = fs.readFileSync(new URL('./measure.mjs', import.meta.url), 'utf8');
const inflate = new Function(`return (${src.slice(src.indexOf('function inflate()'), src.indexOf('function installProbes()'))})`)();
const server = spawn('npx', ['vite', 'preview', '--outDir', dist, '--port', '4396', '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
await page.addInitScript(() => localStorage.setItem('skipSetup', '1'));
await page.goto('http://localhost:4396/'); await page.getByRole('button', { name: 'Explore with demo data' }).click();
await page.locator('.screen.active [data-task-id]').first().waitFor();
await page.evaluate(inflate);
for (const [from, re] of [['#/week', /^Anytime this month/], ['#/upcoming', /^Inbox/], ['#/month', /^Someday/], ['#/settings', /^Anytime this week/]]) {
  await page.evaluate((h) => { location.hash = h; }, from); await page.waitForTimeout(2000);
  const item = page.locator('.navitem').filter({ hasText: re }).first();
  await item.evaluate((el) => { window.__renders = {}; window.__urgent = null; const t0 = performance.now(); new MutationObserver((_, mo) => { if (el.getAttribute('aria-current') === 'page') { window.__urgent = { ms: Math.round(performance.now() - t0), ...window.__renders }; mo.disconnect(); } }).observe(el, { attributes: true }); });
  await page.evaluate(() => { window.__changes = []; window.__unsub?.(); window.__unsub = window.__store.subscribe((n, o) => { const keys = Object.keys(n).filter((k) => n[k] !== o[k]); const pk = n.prefs !== o.prefs ? Object.keys(n.prefs).filter((k) => n.prefs[k] !== o.prefs[k]) : []; window.__changes.push(Math.round(performance.now()) + ' ' + keys.join(',') + (pk.length ? ' prefs:' + pk.join(',') : '')); }); });
  await item.click(); await page.waitForTimeout(2500);
  console.log('  store changes:', JSON.stringify(await page.evaluate(() => window.__changes)));
  console.log(from, '->', re, JSON.stringify(await page.evaluate(() => ({ urgent: window.__urgent, total: window.__renders }))));
}
for (const [what, act, sel] of [['composer', async () => page.keyboard.press('q'), '.composerbox'], ['search', async () => page.keyboard.press('/'), '.sheet-search'], ['detail', async () => page.locator('.screen.active [data-task-id] .ttitle').nth(2).click(), '.detail-top']]) {
  await page.evaluate(() => { location.hash = '#/week'; }); await page.waitForTimeout(1500);
  await page.locator('.screen.active').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.evaluate(() => { window.__renders = {}; window.__changes = []; window.__unsub?.(); window.__unsub = window.__store.subscribe((n, o) => { const keys = Object.keys(n).filter((k) => n[k] !== o[k]); window.__changes.push(keys.join(',')); }); });
  await act(); await page.locator(sel).first().waitFor(); await page.waitForTimeout(800);
  console.log('open', what, JSON.stringify(await page.evaluate(() => [window.__renders, window.__changes])));
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
}
await b.close(); server.kill();
