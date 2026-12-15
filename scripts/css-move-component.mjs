// node scripts/css-move-component.mjs <name> <selector-regex> [--report] [--write] [--after=<file>]
// Moves every rule whose selectors ALL match <selector-regex> into src/styles/<name>.css, keeping
// their order, then lists the rule pairs whose relative order flips and that could change the
// result: same property family, same specificity. No such pair = the move cannot change a style.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { makeLib } from './css-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') + '/';
const [name, pattern] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const flag = (k) => process.argv.find((a) => a.startsWith(`--${k}`));
const write = !!flag('write');
const afterArg = (flag('after') || '').split('=')[1];
const appendMode = fs.existsSync(root + `src/styles/${name}.css`);
const frozen = new Set((process.env.FROZEN || 'task-row,group-head,sidebar,menus,sheets,composer,board-table,settings').split(',').concat(appendMode ? [name] : []));
const reMatch = new RegExp(pattern);
const reNot = process.env.EXCLUDE ? new RegExp(process.env.EXCLUDE) : null;
const re = { test: (x) => reMatch.test(x) && !(reNot && reNot.test(x)) };
const files = [...fs.readFileSync(root + 'src/main.tsx', 'utf8').matchAll(/import '\.\/styles\/([\w-]+)\.css';/g)].map((m) => m[1]);
if (!pattern || !pattern.trim()) { console.error('Give a selector pattern.'); process.exit(1); }
const fileOf = (n) => `src/styles/${n}.css`;

const { spec, family, canCoexist } = makeLib(root);

// Flatten every file into ordered units.
const units = [];
const asts = {};
for (const f of files) {
  const ast = postcss.parse(fs.readFileSync(root + fileOf(f), 'utf8'), { from: fileOf(f) });
  const visit = (node, ctx) => {
    node.each((n) => {
      if (n.type === 'rule') units.push({ f, rule: n, ctx, order: units.length });
      else if (n.type === 'atrule' && /^(media|supports)$/.test(n.name)) visit(n, `${ctx}@${n.name} ${n.params} `);
    });
  };
  visit(ast, '');
  asts[f] = ast;
}
// A rule whose selector list is part task row, part something else is split in two, side by side.
for (const u of [...units]) {
  const sels = u.rule.selectors;
  if (!frozen.has(u.f) && sels.some((x) => re.test(x)) && !sels.every((x) => re.test(x))) {
    const yes = sels.filter((x) => re.test(x)), no = sels.filter((x) => !re.test(x));
    const twin = u.rule.clone();
    twin.selectors = yes; u.rule.selectors = no;
    u.rule.parent.insertBefore(u.rule, twin);
    units.splice(units.indexOf(u), 0, { f: u.f, rule: twin, ctx: u.ctx, order: u.order - 0.5 });
  }
}
units.forEach((u, i) => { u.order = i; });
for (const u of units) {
  u.move = !frozen.has(u.f) && u.rule.selectors.every((s) => re.test(s));
  u.partial = !u.move && !frozen.has(u.f) && u.rule.selectors.some((s) => re.test(s));
  u.specs = u.rule.selectors.map(spec);
  u.props = new Set(u.rule.nodes.filter((d) => d.type === 'decl').map((d) => family(d.prop)));
}
const moved = units.filter((u) => u.move);
console.log(`${moved.length} rules match; ${units.filter((u) => u.partial).length} mixed rules stay where they are.`);


const risky = (m, u) => {
  if (![...m.props].some((p) => u.props.has(p))) return false;
  return m.rule.selectors.some((sa, i) => u.rule.selectors.some((sb, j) => {
    const a = m.specs[i], b = u.specs[j];
    return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && canCoexist(sa, sb);
  }));
};
// Un-move any rule involved in a risky flip, until none is left; the fewer left behind, the better the place.
const solve = (pos) => {
  const kept = new Set();
  for (;;) {
    const bad = new Set();
    for (const m of moved) {
      if (kept.has(m)) continue;
      for (const u of units) {
        if (u.move && !kept.has(u)) continue;
        const uBefore = files.indexOf(u.f) < pos;
        const wasBefore = u.order < m.order;
        if (uBefore !== wasBefore && risky(m, u)) { bad.add(m); break; }
      }
    }
    if (!bad.size) break;
    for (const m of bad) kept.add(m);
  }
  return kept;
};
const results = [];
for (let pos = 0; pos <= files.length; pos++) results.push({ pos, kept: solve(pos) });
for (const r of results) console.log(`  load after ${r.pos === 0 ? 'nothing' : files[r.pos - 1]}: ${r.kept.size} rules would have to stay`);
const idx = moved.map((m) => files.indexOf(m.f)).sort((a, b) => a - b);
const median = idx.length ? idx[Math.floor(idx.length / 2)] + 0.5 : 0;
const better = (a, b) => (b.kept.size - a.kept.size || Math.abs(b.pos - median) - Math.abs(a.pos - median)) < 0;
const best = appendMode ? results[files.indexOf(name) + 1] : afterArg ? results[files.indexOf(afterArg) + 1] : results.reduce((a, b) => (better(a, b) ? b : a));
console.log(`Best: load after ${best.pos === 0 ? 'nothing' : files[best.pos - 1]}; ${best.kept.size} rules stay where they are.`);
best.flips = [];
for (const m of best.kept) m.move = false;
moved.splice(0, moved.length, ...moved.filter((m) => !best.kept.has(m)));
if (flag('keep')) for (const m of best.kept) console.log(`  stays: ${m.f}:${m.rule.source.start.line} ${m.rule.selector.slice(0, 90)}`);
if (flag('report')) {
  for (const [m, u] of best.flips.slice(0, Number(process.env.SHOW || 30))) {
    console.log(`- ${m.f}:${m.rule.source.start.line} ${m.rule.selector.slice(0, 70)}\n    vs ${u.f}:${u.rule.source.start.line} ${u.rule.selector.slice(0, 70)}`);
  }
}
if (write) {
  const out = [];
  let lastCtx = '';
  const open = (ctx) => ctx.trim() ? ctx.trim().split(/ (?=@)/).map((c) => `${c.trim()}{`) : [];
  for (const m of moved) {
    if (m.ctx !== lastCtx) {
      if (lastCtx) out.push(...open(lastCtx).map(() => '}'));
      out.push(...open(m.ctx));
      lastCtx = m.ctx;
    }
    const clone = m.rule.clone();
    clone.raws.before = '\n';
    out.push(clone.toString());
  }
  if (lastCtx) out.push(...open(lastCtx).map(() => '}'));
  for (const m of moved) m.rule.remove();
  for (const f of files) {
    asts[f].walkAtRules(/^(media|supports)$/, (a) => { if (!a.nodes?.length) a.remove(); });
    fs.writeFileSync(root + fileOf(f), asts[f].toString());
  }
  fs.writeFileSync(root + fileOf(name), appendMode ? `${fs.readFileSync(root + fileOf(name), 'utf8').trimEnd()}\n${out.join('\n')}\n` : `/* ${name}: every rule of this component, in the order it had. */\n${out.join('\n')}\n`);
  let main = fs.readFileSync(root + 'src/main.tsx', 'utf8');
  const anchor = best.pos === 0 ? null : `import './styles/${files[best.pos - 1]}.css';`;
  const line = `import './styles/${name}.css';`;
  if (!appendMode) main = anchor ? main.replace(anchor, `${anchor}\n${line}`) : main.replace("import './styles/app.css';", `${line}\nimport './styles/app.css';`);
  fs.writeFileSync(root + 'src/main.tsx', main);
  console.log(`Wrote src/styles/${name}.css (${moved.length} rules).`);
}
