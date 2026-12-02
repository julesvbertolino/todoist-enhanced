/* eslint-disable */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
const [dist] = process.argv.slice(2);
const server = spawn('npx', ['vite', 'preview', '--outDir', dist, '--port', '4395', '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const b = await chromium.launch();
const snap = () => { const ov = [...document.querySelectorAll('.overlay')].pop(); const props = ['display', 'position', 'zIndex', 'marginTop', 'marginBottom', 'marginLeft', 'paddingTop', 'paddingLeft', 'fontSize', 'lineHeight', 'color', 'backgroundColor', 'gap', 'gridTemplateColumns', 'flexDirection', 'borderRadius', 'boxShadow', 'opacity', 'visibility', 'fontWeight']; return [ov, ...ov.querySelectorAll('*')].map((el, i) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { i, tag: el.tagName + '.' + (el.className?.baseVal ?? el.className), s: props.map((p) => cs[p]).join('|'), r: [r.x, r.y, r.width, r.height].map(Math.round).join(',') }; }); };
async function check(name, setup, opts = {}) {
  const page = await b.newPage({ viewport: opts.viewport ?? { width: 1440, height: 900 }, locale: 'en-US' });
  await page.addInitScript(() => localStorage.setItem('skipSetup', '1'));
  await page.goto('http://localhost:4395/'); await page.getByRole('button', { name: 'Explore with demo data' }).click();
  await page.locator('.screen.active [data-task-id]').first().waitFor();
  if (opts.prefs) { await page.evaluate((p) => window.__store.getState().setPrefs(p), opts.prefs); await page.waitForTimeout(300); }
  await setup(page); await page.waitForTimeout(700);
  const before = await page.evaluate(`(${snap})()`);
  await page.evaluate(() => { const ov = [...document.querySelectorAll('.overlay')].pop(); window.__home = [ov.parentElement, ov.nextSibling]; document.body.appendChild(ov); });
  await page.waitForTimeout(1000);
  const after = await page.evaluate(`(${snap})()`);
  const diffs = before.filter((x, i) => after[i] && (x.s !== after[i].s || x.r !== after[i].r)).map((x) => { const y = after[x.i]; return `${x.tag}\n   S ${x.s === y.s ? '=' : x.s + '\n  -> ' + y.s}\n   R ${x.r} -> ${y.r}`; });
  console.log(`== ${name}: ${before.length} elements, ${diffs.length} differ`); diffs.slice(0, 8).forEach((d) => console.log(d));
  await page.close();
}
const openDetail = async (p) => { await p.locator('.screen.active [data-task-id] .ttitle').nth(1).click(); };
await check('composer', async (p) => { await p.keyboard.press('q'); });
await check('composer compact', async (p) => { await p.keyboard.press('q'); }, { prefs: { density: 'compact' } });
await check('detail modal', openDetail, { prefs: { taskOpen: 'modal' } });
await check('detail panel', openDetail, { prefs: { taskOpen: 'panel' } });
await check('detail compact', openDetail, { prefs: { density: 'compact' } });
await check('search', async (p) => { await p.keyboard.press('/'); });
await check('shortcuts', async (p) => { await p.keyboard.press('?'); });
await check('insights', async (p) => { await p.keyboard.press('i'); });
await check('phone composer', async (p) => { await p.locator('.mobile-nav .fab').click(); }, { viewport: { width: 390, height: 844 } });
await check('phone detail', openDetail, { viewport: { width: 390, height: 844 } });
await check('phone browse', async (p) => { await p.locator('.mobile-top .iconbtn').first().click(); }, { viewport: { width: 390, height: 844 } });
await b.close(); server.kill();
