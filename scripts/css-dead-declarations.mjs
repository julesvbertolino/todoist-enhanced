// node scripts/css-dead-declarations.mjs [--list] [--write]
// Removes declarations that a later rule with the very same selector, in the
// very same @media/@supports context, sets again for the same property.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') + '/';
const order = ['app', 'additions', 'theme', 'polish', 'v2', 'viewtabs', 'table', 'mobile', 'pomodoro'].map((n) => `src/styles/${n}.css`);
const write = process.argv.includes('--write');
const RISKY = /dvh|svh|lvh|dvw|svw|lvw|color-mix|oklch|oklab|lch\(|lab\(|env\(|clamp\(|min\(|max\(|-webkit-|-moz-|fit-content|max-content|min-content|stretch|anchor|subgrid|text-wrap|light-dark|calc-size|round\(|cqw|cqh|cqi|var\(/i;
const RISKY_SELECTOR = /:has\(|:is\(|:where\(|::-|:-|::backdrop|:focus-visible|:user-|::marker|@/;
const asts = order.map((file) => ({ file, ast: postcss.parse(fs.readFileSync(root + file, 'utf8'), { from: file }) }));
const context = (node) => {
  const parts = [];
  for (let p = node.parent; p && p.type !== 'root'; p = p.parent) {
    if (p.type === 'atrule') parts.unshift(`@${p.name} ${p.params.replace(/\s+/g, ' ').trim()}`);
    else if (p.type === 'rule') parts.unshift(`rule ${p.selector}`);
  }
  return parts.join(' / ');
};
const norm = (s) => s.replace(/\s+/g, ' ').replace(/\s*([>+~,])\s*/g, '$1').trim();
// All declarations in cascade order.
const all = [];
for (const { file, ast } of asts) {
  ast.walkDecls((decl) => {
    const rule = decl.parent;
    if (!rule || rule.type !== 'rule') return;
    if (rule.parent && rule.parent.type === 'atrule' && /keyframes/.test(rule.parent.name)) return;
    all.push({ file, decl, key: `${context(rule)} || ${norm(rule.selector)}`, prop: decl.prop.toLowerCase(), important: !!decl.important, selector: rule.selector });
  });
}
const dead = [];
// Walk backwards: remember, per key and property, the strongest later declaration.
const later = new Map();
for (let i = all.length - 1; i >= 0; i -= 1) {
  const d = all[i];
  if (d.prop.startsWith('--')) { /* custom properties are values, not styles: same rule applies */ }
  const id = `${d.key} ## ${d.prop}`;
  const killer = later.get(id);
  if (killer && (!d.important || killer.important) && !RISKY_SELECTOR.test(d.selector)) {
    dead.push({ d, killer });
  }
  const safeKiller = !RISKY.test(d.decl.value) && !RISKY_SELECTOR.test(d.selector);
  if (safeKiller) {
    const prev = later.get(id);
    if (!prev || d.important || !prev.important) later.set(id, { important: d.important || (prev?.important ?? false) });
  }
}
console.log(`dead declarations: ${dead.length}`);
const byFile = {};
for (const { d } of dead) byFile[d.file] = (byFile[d.file] ?? 0) + 1;
console.log(byFile);
if (process.argv.includes('--list')) for (const { d } of dead.slice(0, 60)) console.log(`${d.file}:${d.decl.source.start.line}  ${d.selector.slice(0, 60)} { ${d.decl.prop}: ${d.decl.value} }`);
if (write) {
  for (const { d } of dead) {
    const rule = d.decl.parent;
    d.decl.remove();
    if (rule.nodes.filter((n) => n.type === 'decl').length === 0 && rule.nodes.every((n) => n.type !== 'rule' && n.type !== 'atrule')) rule.remove();
  }
  for (const { file, ast } of asts) {
    ast.walkAtRules((at) => { if (/media|supports/.test(at.name) && (!at.nodes || at.nodes.length === 0)) at.remove(); });
    fs.writeFileSync(root + file, ast.toString());
  }
}
