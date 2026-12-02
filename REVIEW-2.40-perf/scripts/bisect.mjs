/* eslint-disable */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const [dist] = process.argv.slice(2);
const src = fs.readFileSync(new URL('./measure.mjs', import.meta.url), 'utf8');
const inflate = new Function(`return (${src.slice(src.indexOf('function inflate()'), src.indexOf('function installProbes()'))})`)();
const server = spawn('npx', ['vite', 'preview', '--outDir', dist, '--port', '4394', '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(() => localStorage.setItem('skipSetup', '1'));
await page.goto('http://localhost:4394/'); await page.getByRole('button', { name: 'Explore with demo data' }).click();
await page.locator('.screen.active [data-task-id]').first().waitFor();
await page.evaluate(inflate);
await page.evaluate(() => { location.hash = '#/project/home'; }); await page.waitForTimeout(1500);
await page.keyboard.press('q'); await page.waitForTimeout(800);
const res = await page.evaluate(() => {
  const ta = document.querySelector('textarea.composer-name');
  const cost = () => { const ts = []; for (let i = 0; i < 15; i++) { ta.defaultValue = 'abc' + i; const t = performance.now(); ta.style.height = 'auto'; void ta.scrollHeight; ts.push(performance.now() - t); } ts.sort((a, b) => a - b); return ts[7]; };
  const all = []; const walk = (list) => { for (const r of list) { if (r.cssRules && !r.selectorText) walk(r.cssRules); else if ((r.selectorText || '').includes(':has(')) all.push(r); } };
  for (const sh of document.styleSheets) walk(sh.cssRules);
  const saved = all.map((r) => r.selectorText);
  const disable = (set) => all.forEach((r, i) => { r.selectorText = set.has(i) ? ':not(*)#__off' : saved[i]; });
  const variant = (fn) => { const ts = []; for (let i = 0; i < 15; i++) { const t = performance.now(); fn(i); void ta.scrollHeight; ts.push(performance.now() - t); } ts.sort((a, b) => a - b); return ts[7]; };
  const onlyDefault = variant((i) => { ta.defaultValue = 'x' + i; });
  const onlyValue = variant((i) => { ta.value = 'y' + i; });
  const onlyStyle = variant((i) => { ta.style.height = i % 2 ? 'auto' : '40px'; });
  const onlyChar = variant((i) => { document.querySelector('.namemirror span') && (document.querySelector('.namemirror span').firstChild.data = 'z' + i); });
  const inp = document.createElement('input'); ta.parentElement.appendChild(inp);
  const inputDefault = variant((i) => { inp.defaultValue = 'w' + i; });
  const inputValue = variant((i) => { inp.value = 'v' + i; });
  inp.remove();
  const insertEl = variant(() => { const d = document.createElement('span'); ta.parentElement.appendChild(d); void ta.scrollHeight; d.remove(); });
  const ov = document.querySelector('.overlay.open'); const home = ov.parentElement; const next = ov.nextSibling;
  const holder = document.createElement('div'); document.body.appendChild(holder); holder.appendChild(ov); void document.body.offsetHeight;
  const movedDefault = variant((i) => { ta.defaultValue = 'm' + i; });
  const movedInsert = variant(() => { const d = document.createElement('span'); ta.parentElement.appendChild(d); void ta.scrollHeight; d.remove(); });
  home.insertBefore(ov, next); holder.remove();
  const base = cost(); window.__v = { onlyDefault, onlyValue, onlyStyle, onlyChar, inputDefault, inputValue, insertEl, movedDefault, movedInsert }; disable(new Set(all.keys())); const none = cost(); disable(new Set());
  // find culprits individually: disable all but candidates, greedy
  const culprits = []; const ok = (set) => { disable(set); return cost() < (base + none) / 2; };
  // bisection over indices: find minimal set whose ENABLING causes slowness
  const search = (lo, hi, others) => { // others: indices enabled (kept)
    const enabled = new Set([...others]); for (let i = lo; i < hi; i++) enabled.add(i);
    const off = new Set(all.keys()); for (const i of enabled) off.delete(i);
    disable(off); if (cost() < (base + none) / 2) return; // fast: no culprit here
    if (hi - lo === 1) { culprits.push(lo); return; }
    const mid = (lo + hi) >> 1; search(lo, mid, others); search(mid, hi, others);
  };
  const single = []; for (let i = 0; i < all.length; i++) { const off = new Set(all.keys()); off.delete(i); disable(off); const c = cost(); if (c > 1) single.push([Math.round(c * 10) / 10, saved[i]]); }
  const halves = []; for (const [lo, hi] of [[0, all.length >> 1], [all.length >> 1, all.length]]) { const off = new Set(all.keys()); for (let i = lo; i < hi; i++) off.delete(i); disable(off); halves.push(cost()); }
  disable(new Set()); return { v: window.__v, base, none, halves, single: single.sort((a, b) => b[0] - a[0]) };
  return { base, none, culprits: culprits.map((i) => saved[i]) };
});
console.log(JSON.stringify(res, null, 1));
await b.close(); server.kill();
