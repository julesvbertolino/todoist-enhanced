// node scripts/css-order-audit.mjs [base-ref=origin/staging] [--all]
// Compares the order of every CSS selector instance now with its order at <base-ref>. A pair is reported
// when the two flipped, share a property family, have the same specificity and can sit on one element
// (their last compound selectors can share classes, judged from the className strings in src).
// A pair that is not reported cannot change a computed style by the move.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { makeLib } from './css-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') + '/';
const ref = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'origin/staging';
const { spec, family, canCoexist } = makeLib(root);
const base = ['app', 'additions', 'theme', 'polish', 'v2', 'viewtabs', 'table', 'mobile', 'pomodoro'];
const current = [...fs.readFileSync(root + 'src/main.tsx', 'utf8').matchAll(/import '\.\/styles\/([\w-]+)\.css';/g)].map((m) => m[1]);

const instances = (readFile, files) => {
  const out = [];
  let ruleId = 0;
  for (const f of files) {
    const ast = postcss.parse(readFile(f), { from: f });
    const visit = (node, ctx) => node.each((n) => {
      if (n.type === 'rule') {
        const decls = n.nodes.filter((d) => d.type === 'decl');
        const declKey = decls.map((d) => `${d.prop}:${d.value}${d.important ? '!' : ''}`).join(';');
        const props = new Set(decls.map((d) => family(d.prop)));
        ruleId++;
        for (const sel of n.selectors) {
          const s = sel.trim().replace(/\s+/g, ' ');
          out.push({ f, line: n.source.start.line, ctx, sel: s, key: `${ctx}|${s}|${declKey}`, props, rule: ruleId, spec: spec(s), pos: out.length });
        }
      } else if (n.type === 'atrule' && /^(media|supports)$/.test(n.name)) visit(n, `${ctx}@${n.name} ${n.params} `);
    });
    visit(ast, '');
  }
  return out;
};

const orig = instances((f) => execSync(`git show ${ref}:src/styles/${f}.css`, { cwd: root, maxBuffer: 1 << 26 }).toString(), base);
const now = instances((f) => fs.readFileSync(root + `src/styles/${f}.css`, 'utf8'), current);

const buckets = new Map();
for (const o of orig) { if (!buckets.has(o.key)) buckets.set(o.key, []); buckets.get(o.key).push(o); }
const seen = new Map();
let unmatched = 0;
for (const n of now) {
  const list = buckets.get(n.key);
  const k = seen.get(n.key) || 0;
  seen.set(n.key, k + 1);
  if (!list || !list[k]) { unmatched++; n.o = null; } else n.o = list[k];
}
console.log(`${orig.length} selectors at ${ref}, ${now.length} now, ${unmatched} not found at the base (changed declarations).`);

const byFamily = new Map();
for (const n of now) if (n.o) for (const p of n.props) { if (!byFamily.has(p)) byFamily.set(p, []); byFamily.get(p).push(n); }
const found = new Map();
for (const [p, list] of byFamily) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      // a is before b now (list is in current order). Flipped when the base had b before a.
      if (b.o.pos >= a.o.pos) continue;
      if (a.o.rule === b.o.rule) continue;
      if (a.spec[0] !== b.spec[0] || a.spec[1] !== b.spec[1] || a.spec[2] !== b.spec[2]) continue;
      if (a.sel === b.sel) continue;
      if (!canCoexist(a.sel, b.sel)) continue;
      found.set(`${a.pos}|${b.pos}`, [a, b, p]);
    }
  }
}
const rows = [...found.values()];
console.log(`${rows.length} flipped pairs that could matter.`);
const show = process.argv.includes('--all') ? rows.length : 60;
for (const [a, b, p] of rows.slice(0, show)) {
  console.log(`- [${p}] ${a.f}:${a.line} ${a.sel.slice(0, 70)}\n    now before ${b.f}:${b.line} ${b.sel.slice(0, 70)}`);
}
