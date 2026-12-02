/* eslint-disable */
// node profile.mjs <dist> <scenario>  — prints top self-time and total-time functions
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const [dist, scenario] = process.argv.slice(2);
const src = fs.readFileSync(new URL('./measure.mjs', import.meta.url), 'utf8');
const inflate = new Function(`return (${src.slice(src.indexOf('function inflate()'), src.indexOf('function installProbes()'))})`)();
const server = spawn('npx', ['vite', 'preview', '--outDir', dist, '--port', '4392', '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', locale: 'en-US' }); const page = await ctx.newPage();
await page.addInitScript(() => localStorage.setItem('skipSetup', '1'));
await page.goto('http://localhost:4392/'); await page.getByRole('button', { name: 'Explore with demo data' }).click();
await page.locator('.screen.active [data-task-id]').first().waitFor();
await page.evaluate(inflate);
const cdp = await ctx.newCDPSession(page);
const scenarios = {
  nav: async () => { await page.evaluate(() => { location.hash = '#/settings'; }); await page.waitForTimeout(800); await start(); await page.locator('.navitem').filter({ hasText: /^Someday/ }).first().click(); await page.waitForTimeout(1500); },
  week: async () => { await page.evaluate(() => { location.hash = '#/settings'; }); await page.waitForTimeout(800); await start(); await page.locator('.navitem').filter({ hasText: /^Anytime this week/ }).first().click(); await page.waitForTimeout(1500); },
  project: async () => { await page.evaluate(() => { location.hash = '#/week'; }); await page.waitForTimeout(800); await start(); await page.evaluate(() => { location.hash = '#/project/home'; }); await page.waitForTimeout(1500); },
  month: async () => { await page.evaluate(() => { location.hash = '#/week'; }); await page.waitForTimeout(1500); await start(); await page.locator('.navitem').filter({ hasText: /^Anytime this month/ }).first().click(); await page.waitForTimeout(250); },
  inbox: async () => { await page.evaluate(() => { location.hash = '#/upcoming'; }); await page.waitForTimeout(1500); await start(); await page.locator('.navitem').filter({ hasText: /^Inbox/ }).first().click(); await page.waitForTimeout(250); },
  monthHL: async () => { await page.evaluate(() => { location.hash = '#/week'; }); await page.waitForTimeout(1500); const item = page.locator('.navitem').filter({ hasText: /^Anytime this month/ }).first(); await item.evaluate((el) => { window.__hl = new Promise((r) => new MutationObserver(() => { if (el.getAttribute('aria-current') === 'page') r(); }).observe(el, { attributes: true })); }); await start(); await item.click({ noWaitAfter: true }); await page.evaluate(() => window.__hl); },
  q: async () => { await page.evaluate(() => { location.hash = '#/project/home'; }); await page.waitForTimeout(1500); await start(); await page.keyboard.press('q'); await page.waitForTimeout(1500); },
  type: async () => { await page.evaluate(() => { location.hash = '#/project/home'; }); await page.waitForTimeout(1500); await page.keyboard.press('q'); await page.waitForTimeout(800); if (process.env.PRE) console.log('PRE', await page.evaluate(process.env.PRE)); await start(); await page.keyboard.type('Call the bakery tomorrow', { delay: 60 }); await page.waitForTimeout(300); },
  detail: async () => { await page.evaluate(() => { location.hash = '#/project/home'; }); await page.waitForTimeout(1500); await start(); await page.locator('.screen.active [data-task-id] .ttitle').nth(3).click(); await page.waitForTimeout(1500); },
};
async function start() { if (process.env.TRACE) { await b._tracing?.start?.(); return startTrace(); } await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 }); await cdp.send('Profiler.start'); }
let traceChunks = [];
async function startTrace() { cdp.on('Tracing.dataCollected', (e) => traceChunks.push(...e.value)); await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink'] , recordMode: 'recordAsMuchAsPossible'} }); }
await scenarios[scenario]();
if (process.env.TRACE) {
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r)); await cdp.send('Tracing.end'); await done;
  const sum = new Map(); const layouts = []; const styles = [];
  for (const e of traceChunks) { if (e.ph !== 'X' || !e.dur) continue; const k = e.name; sum.set(k, (sum.get(k) ?? 0) + e.dur / 1000);
    if (e.name === 'Layout') layouts.push([e.dur / 1000, e.args?.beginData?.dirtyObjects, e.args?.beginData?.totalObjects, e.args?.beginData?.partialLayout, e.args?.beginData?.stackTrace?.[0]?.functionName]);
    if (e.name === 'UpdateLayoutTree') styles.push([e.dur / 1000, e.args?.elementCount, e.args?.beginData?.stackTrace?.[0]?.functionName]); }
  console.log([...sum].filter(([k]) => ['Layout','UpdateLayoutTree','RecalculateStyles','FunctionCall','EventDispatch','Paint','PrePaint','Layerize','HitTest','ParseAuthorStyleSheet','TimerFire','FireAnimationFrame','RunMicrotasks','v8.run','RunTask'].includes(k)).map(([k,v]) => `${k} ${v.toFixed(0)}`).join('\n'));
  console.log('layouts (ms,dirty,total,partial,caller):'); layouts.sort((a,b)=>b[0]-a[0]).slice(0,12).forEach((l)=>console.log(JSON.stringify(l)));
  console.log('style (ms,elements,caller):'); styles.sort((a,b)=>b[0]-a[0]).slice(0,12).forEach((l)=>console.log(JSON.stringify(l)));
  await b.close(); server.kill(); process.exit(0);
}
const { profile } = await cdp.send('Profiler.stop');
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const dt = new Map(); profile.samples.forEach((id, i) => dt.set(id, (dt.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000));
const self = new Map(); const total = new Map();
const key = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
for (const [id, t] of dt) { const n = byId.get(id); self.set(key(n), (self.get(key(n)) ?? 0) + t); const seen = new Set(); let cur = id; while (cur) { const k = key(byId.get(cur)); if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) ?? 0) + t); } cur = parent.get(cur); } }
const top = (m, n) => [...m].filter(([k]) => !/^\((idle|program|root|garbage collector)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${v.toFixed(0).padStart(6)} ${k}`).join('\n');
console.log('--- self ---\n' + top(self, 25) + '\n--- total ---\n' + top(total, 60));
await b.close(); server.kill();
