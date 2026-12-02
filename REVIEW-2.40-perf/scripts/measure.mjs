/* eslint-disable */
// Usage: node measure.mjs <distDir> <label> [throttle=1,4] [runs=3]
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
const [dist, label, throttles = '1,4', runsArg = '3'] = process.argv.slice(2);
const PORT = 4400 + Math.floor(Math.random() * 400);
const server = spawn('npx', ['vite', 'preview', '--outDir', dist, '--port', String(PORT), '--strictPort'], { cwd: process.cwd(), stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const browser = await chromium.launch();
const results = {};
const add = (k, v) => { console.error(k, Math.round(v)); (results[k] ??= []).push(Math.round(v)); };
try {
  for (const rate of throttles.split(',').map(Number)) {
    for (let run = 0; run < Number(runsArg); run++) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block' });
      const page = await ctx.newPage(); page.on('crash', () => console.error('CRASH')); page.on('pageerror', (e) => console.error('pageerror', e.message));
      await page.addInitScript(() => { localStorage.setItem('skipSetup', '1'); });
      await page.goto(`http://localhost:${PORT}/`);
      await page.getByRole('button', { name: 'Explore with demo data' }).click();
      await page.locator('.screen.active [data-task-id]').first().waitFor();
      await page.evaluate(inflate);
      await page.evaluate(() => { location.hash = '#/settings'; });
      await page.waitForTimeout(800);
      await page.evaluate(installProbes);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      const tag = `x${rate}`;
      // #514 sidebar navigation
      for (const [name, hash, re] of [['Week', '#/week', /^Anytime this week/], ['Month', '#/month', /^Anytime this month/], ['Someday', '#/someday', /^Someday/], ['Upcoming', '#/upcoming', /^Upcoming/], ['Inbox', '#/inbox', /^Inbox/], ['Project', '#/project/perfp-1', /Perf 1(\D|$)/]]) {
        const item = page.locator('.navitem').filter({ hasText: re }).first();
        await page.evaluate(() => { document.querySelectorAll('[data-probe]').forEach((e) => e.removeAttribute('data-probe')); window.__probe.arm(); });
        await item.evaluate((el) => el.setAttribute('data-probe', '1'));
        await item.click({ noWaitAfter: true });
        const r = await page.evaluate((h) => window.__probe.waitNav(h), hash);
        add(`nav ${name} highlight ${tag}`, r.highlight); add(`nav ${name} list ${tag}`, r.list); add(`nav ${name} longest task ${tag}`, r.longest);
        await page.waitForTimeout(400);
      }
      // #365 long project
      await page.evaluate(() => { location.hash = '#/week'; }); await page.waitForTimeout(800);
      await page.evaluate(() => window.__probe.arm());
      await page.evaluate(() => { location.hash = '#/project/home'; });
      const big = await page.evaluate(() => window.__probe.waitNav('#/project/home', true));
      add(`open 1000-task project ${tag}`, big.list); add(`open 1000-task project longest task ${tag}`, big.longest);
      add(`DOM elements in project ${tag}`, await page.evaluate(() => document.querySelectorAll('*').length));
      await page.waitForTimeout(600);
      // #367 overlays
      for (const [key, sel] of [['q', '.composerbox'], ['/', '[role="dialog"] input[type="search"], .searchsheet input, [role="dialog"][aria-label="Search"]'], ['?', '[role="dialog"]']]) {
        await page.locator('.screen.active').click({ position: { x: 5, y: 5 } }).catch(() => {});
        await page.evaluate(() => window.__probe.arm());
        await page.keyboard.press(key);
        const ms = await page.evaluate((s) => window.__probe.waitVisible(s), sel);
        add(`overlay ${key} ${tag}`, ms);
        await page.keyboard.press('Escape'); await page.waitForTimeout(400);
        if (await page.locator('[role="dialog"]').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
      }
      await page.evaluate(() => window.__probe.arm());
      await page.locator('.screen.active [data-task-id] .ttitle').nth(3).click({ noWaitAfter: true });
      add(`overlay task detail ${tag}`, await page.evaluate(() => window.__probe.waitVisible('.taskdetail, [role="dialog"]')));
      await page.keyboard.press('Escape'); await page.waitForTimeout(400);
      // #366 typing
      await page.keyboard.press('q'); await page.locator('.composerbox').waitFor();
      await page.evaluate(() => window.__probe.armTyping());
      await page.keyboard.type('Call the bakery tomorrow 14h p2', { delay: 60 });
      await page.waitForTimeout(500);
      const t = await page.evaluate(() => window.__probe.typing());
      add(`typing per key median ${tag}`, t.median); add(`typing per key worst ${tag}`, t.max);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await ctx.close();
    }
  }
} finally { await browser.close(); server.kill(); }
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const out = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, { median: median(v), runs: v }]));
console.log(JSON.stringify({ label, out }, null, 1));

function inflate() {
  const store = window.__store; const s = store.getState(); const snap = s.snapshot;
  const base = Object.values(snap.items).find((t) => !t.parent_id && !t.checked);
  const baseProject = Object.values(snap.projects).find((p) => !p.inbox_project && !p.is_archived);
  const projects = { ...snap.projects }; const items = { ...snap.items };
  for (let p = 1; p <= 46; p++) projects[`perfp-${p}`] = { ...baseProject, id: `perfp-${p}`, name: `Perf ${p}`, parent_id: null, child_order: 100 + p, order_key: null, is_favorite: false };
  const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); };
  for (let i = 0; i < 3000; i++) {
    const r = i % 50; // deterministic mix
    let due = null; let labels = [];
    if (r < 2) due = day(-1 - (i % 9)); else if (r < 5) due = day(0); else if (r < 21) due = day(1 + (i % 40));
    else if (r < 28) labels = ['week']; else if (r < 32) labels = ['thismonth'];
    if (i % 7 === 0) labels = [...labels, 'quick'];
    const project = i < 1000 ? 'home' : `perfp-${1 + (i % 46)}`;
    items[`perf-${i}`] = { ...base, id: `perf-${i}`, content: `Performance task ${i} with a realistic length title`, project_id: project, section_id: null, parent_id: null, checked: false, is_deleted: false, child_order: 1000 + i, order_key: null, day_order: i, priority: 1 + (i % 4), labels, deadline: null, duration: null, description: i % 5 ? '' : 'Notes', due: due ? { date: due, timezone: null, string: due, lang: 'en', is_recurring: false } : null };
  }
  store.setState({ snapshot: { ...snap, projects, items } });
  return Object.keys(items).length;
}
function installProbes() {
  const longs = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) longs.push(e); }).observe({ type: 'longtask', buffered: false });
  const events = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) events.push(e); }).observe({ type: 'event', durationThreshold: 0, buffered: false });
  let t0 = 0;
  const paint = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())));
  const until = (check) => new Promise((resolve) => {
    if (check()) return resolve();
    const mo = new MutationObserver(() => { if (check()) { mo.disconnect(); resolve(); } });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current', 'class'] });
  });
  window.__probe = {
    arm() { t0 = performance.now(); longs.length = 0; window.__oldTitle = document.querySelector('.screen.active .ptitle'); window.__oldText = window.__oldTitle?.textContent; document.addEventListener('pointerdown', (e) => { t0 = e.timeStamp; }, { once: true, capture: true }); },
    async waitNav(hash, noHighlight) {
      let highlight = 0; let list = 0;
      const sel = `.sidebar [aria-current="page"]`;
      const hl = noHighlight ? Promise.resolve() : until(() => document.querySelector('[data-probe="1"]')?.getAttribute('aria-current') === 'page').then(paint).then((t) => { highlight = t - t0; });
      const ls = until(() => { const o = window.__oldTitle; const changed = !o || !o.isConnected || o.textContent !== window.__oldText; return changed && document.querySelector('.screen.active .ptitle') && document.querySelector('.screen.active [data-task-id]') && !document.querySelector('.screen.active [role="status"]'); }).then(paint).then((t) => { list = t - t0; });
      await Promise.all([hl, ls]);
      await new Promise((r) => setTimeout(r, 600));
      const longest = longs.reduce((m, e) => Math.max(m, e.duration), 0);
      return { highlight, list, longest };
    },
    async waitVisible(sel) { await until(() => { const el = document.querySelector(sel); return el && el.getBoundingClientRect().height > 0; }); return (await paint()) - t0; },
    armTyping() { events.length = 0; },
    typing() {
      const downs = events.filter((e) => e.name === 'keydown').map((e) => e.startTime).sort((a, b) => a - b);
      const per = downs.map((start, i) => { const end = downs[i + 1] ?? Infinity; const inKey = events.filter((x) => x.startTime >= start - 0.5 && x.startTime < end - 0.5); const proc = inKey.reduce((sum, x) => sum + (x.processingEnd - x.processingStart), 0); const last = Math.max(...inKey.map((x) => x.startTime + x.duration)); void last; return proc; });
      const s = per.sort((a, b) => a - b);
      return { median: s[Math.floor(s.length / 2)] ?? -1, max: s[s.length - 1] ?? -1, n: s.length };
    },
  };
}
