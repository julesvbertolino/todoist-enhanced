// node scripts/css-move-component.mjs <name> <selector-regex> [--report] [--write] [--after=<file>]
// Moves every rule whose selectors ALL match <selector-regex> into src/styles/<name>.css, keeping
// their order, then lists the rule pairs whose relative order flips and that could change the
// result: same property family, same specificity. No such pair = the move cannot change a style.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') + '/';
const [name, pattern] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const flag = (k) => process.argv.find((a) => a.startsWith(`--${k}`));
const write = !!flag('write');
const afterArg = (flag('after') || '').split('=')[1];
const re = new RegExp(pattern);
const files = ['app', 'additions', 'theme', 'polish', 'v2', 'viewtabs', 'table', 'mobile', 'pomodoro'];
const fileOf = (n) => `src/styles/${n}.css`;

const balanced = (s, i) => { let d = 0; for (let j = i; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')' && --d === 0) return j; } return s.length - 1; };
const splitTop = (s) => { const out = []; let d = 0, cur = ''; for (const c of s) { if (c === '(' || c === '[') d++; if (c === ')' || c === ']') d--; if (c === ',' && d === 0) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const gt = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const maxS = (xs) => xs.reduce((m, x) => (gt(x, m) > 0 ? x : m), [0, 0, 0]);
function spec(sel) {
  let s = sel.replace(/"[^"]*"|'[^']*'/g, '');
  let total = [0, 0, 0];
  for (;;) {
    const m = /:(is|not|has|where|matches)\(/.exec(s);
    if (!m) break;
    const open = m.index + m[0].length - 1, close = balanced(s, open);
    const inner = s.slice(open + 1, close);
    if (m[1] !== 'where') total = add(total, maxS(splitTop(inner).map(spec)));
    s = s.slice(0, m.index) + s.slice(close + 1);
  }
  total = add(total, [(s.match(/#[\w-]+/g) || []).length, 0, 0]);
  total = add(total, [0, (s.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)(?!(before|after|first-line|first-letter)\b)[\w-]+(\([^)]*\))?/g) || []).length, 0]);
  const stripped = s.replace(/\[[^\]]*\]|[.#:][\w-]+(\([^)]*\))?/g, ' ').replace(/::?[\w-]+/g, ' ');
  total = add(total, [0, 0, (stripped.match(/(^|[\s>+~])[a-zA-Z][\w-]*/g) || []).length + (s.match(/::[\w-]+|:(before|after|first-line|first-letter)\b/g) || []).length]);
  return total;
}
const family = (p) => {
  p = p.toLowerCase();
  if (p.startsWith('--')) return p;
  if (/^(top|right|bottom|left|inset)/.test(p)) return 'pos';
  if (/^(gap|row-gap|column-gap)$/.test(p)) return 'gap';
  p = p.replace(/^-(webkit|moz)-/, '');
  if (/^(min-|max-)/.test(p)) p = p.replace(/^(min|max)-/, '');
  return p.split('-')[0];
};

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
  if (sels.some((x) => re.test(x)) && !sels.every((x) => re.test(x))) {
    const yes = sels.filter((x) => re.test(x)), no = sels.filter((x) => !re.test(x));
    const twin = u.rule.clone();
    twin.selectors = yes; u.rule.selectors = no;
    u.rule.parent.insertBefore(u.rule, twin);
    units.splice(units.indexOf(u), 0, { f: u.f, rule: twin, ctx: u.ctx, order: u.order - 0.5 });
  }
}
units.forEach((u, i) => { u.order = i; });
for (const u of units) {
  u.move = u.rule.selectors.every((s) => re.test(s));
  u.partial = !u.move && u.rule.selectors.some((s) => re.test(s));
  u.specs = u.rule.selectors.map(spec);
  u.props = new Set(u.rule.nodes.filter((d) => d.type === 'decl').map((d) => family(d.prop)));
}
const moved = units.filter((u) => u.move);
console.log(`${moved.length} rules match; ${units.filter((u) => u.partial).length} mixed rules stay where they are.`);


// Which classes can sit on the same element? Those that share a className expression somewhere in src.
const together = new Map();
const link = (a, b) => { if (!together.has(a)) together.set(a, new Set()); together.get(a).add(b); };
const walk = (d) => fs.readdirSync(root + d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.(tsx?|jsx?)$/.test(e.name) ? [`${d}/${e.name}`] : []));
for (const file of walk('src')) {
  const text = fs.readFileSync(root + file, 'utf8');
  for (const m of text.matchAll(/class(Name)?\s*[=:]\s*/g)) {
    let i = m.index + m[0].length, end = i;
    if (text[i] === '{') { let d = 0; for (end = i; end < text.length; end++) { if (text[end] === '{') d++; else if (text[end] === '}' && --d === 0) break; } }
    else if (/["'`]/.test(text[i])) { end = text.indexOf(text[i], i + 1); }
    const words = new Set();
    for (const lit of text.slice(i, end + 1).matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)) for (const w of lit[2].split(/[\s$/{}]+/)) if (/^[a-z][\w-]*$/i.test(w)) words.add(w);
    const arr = [...words];
    for (const a of arr) for (const b of arr) link(a, b);
  }
  // innerHTML-style strings: class="a b"
  for (const m of text.matchAll(/class="([^"]+)"/g)) { const arr = m[1].split(/\s+/); for (const a of arr) for (const b of arr) link(a, b); }
}
const subjectClasses = (sel) => {
  let s = sel;
  for (;;) { const m = /:(is|not|has|where|matches)\(/.exec(s); if (!m) break; const open = m.index + m[0].length - 1; s = s.slice(0, m.index) + s.slice(balanced(s, open) + 1); }
  s = s.replace(/\[[^\]]*\]/g, '');
  const compounds = s.trim().split(/\s*[>+~]\s*|\s+/);
  const last = compounds[compounds.length - 1] || '';
  return [...last.matchAll(/\.([\w-]+)/g)].map((x) => x[1]);
};
const canCoexist = (selA, selB) => {
  const a = subjectClasses(selA), b = subjectClasses(selB);
  if (!a.length || !b.length) return process.env.TAGS === '1';
  return a.every((x) => b.every((y) => x === y || together.get(x)?.has(y)));
};

const risky = (m, u) => {
  if (![...m.props].some((p) => u.props.has(p))) return false;
  return m.rule.selectors.some((sa, i) => u.rule.selectors.some((sb, j) => {
    const a = m.specs[i], b = u.specs[j];
    return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && canCoexist(sa, sb);
  }));
};
const flipsAt = (pos) => {
  const out = [];
  for (const m of moved) for (const u of units) {
    if (u.move) continue;
    const uBefore = files.indexOf(u.f) < pos;
    const wasBefore = u.order < m.order;
    if (uBefore !== wasBefore && risky(m, u)) out.push([m, u]);
  }
  return out;
};
const results = [];
for (let pos = 0; pos <= files.length; pos++) results.push({ pos, flips: flipsAt(pos) });
for (const r of results) console.log(`  load after ${r.pos === 0 ? 'nothing' : files[r.pos - 1]}: ${r.flips.length} risky pairs`);
const best = afterArg ? results[files.indexOf(afterArg) + 1] : results.reduce((a, b) => (b.flips.length < a.flips.length ? b : a));
console.log(`Best: load after ${best.pos === 0 ? 'nothing' : files[best.pos - 1]}`);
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
  fs.writeFileSync(root + fileOf(name), `/* ${name}: every rule of this component, in the order it had. */\n${out.join('\n')}\n`);
  let main = fs.readFileSync(root + 'src/main.tsx', 'utf8');
  const anchor = best.pos === 0 ? null : `import './styles/${files[best.pos - 1]}.css';`;
  const line = `import './styles/${name}.css';`;
  main = anchor ? main.replace(anchor, `${anchor}\n${line}`) : main.replace("import './styles/app.css';", `${line}\nimport './styles/app.css';`);
  fs.writeFileSync(root + 'src/main.tsx', main);
  console.log(`Wrote src/styles/${name}.css (${moved.length} rules).`);
}
