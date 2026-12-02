/* eslint-disable */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
const [dist] = process.argv.slice(2);
const server = spawn('npx', ['vite', 'preview', '--outDir', dist, '--port', '4397', '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
await page.addInitScript(() => localStorage.setItem('skipSetup', '1'));
await page.goto('http://localhost:4397/'); await page.getByRole('button', { name: 'Explore with demo data' }).click();
await page.locator('.screen.active [data-task-id]').first().waitFor();
await page.evaluate(() => { location.hash = '#/someday'; }); await page.waitForTimeout(1500);
console.log(await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.screen.active .taskwrap')];
  const counts = new Map();
  for (const w of rows) for (const el of w.querySelectorAll('*')) { const c = el.tagName.toLowerCase() + (el.classList[0] ? '.' + el.classList[0] : ''); counts.set(c, (counts.get(c) ?? 0) + 1); }
  const first = rows[0];
  return `rows ${rows.length}, elements/row ${(rows.reduce((n, w) => n + w.querySelectorAll('*').length, 0) / rows.length).toFixed(1)}\n` + [...counts].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${(v / rows.length).toFixed(2)} ${k}`).join('\n') + '\n\n' + first.outerHTML.replace(/ d="[^"]*"/g, '').slice(0, 4000);
}));
await b.close(); server.kill();
