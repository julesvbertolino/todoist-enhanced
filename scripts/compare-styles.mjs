// Compares two style dumps of e2e/visual-382.spec.ts (STYLE_DUMP), property by property.
// node scripts/compare-styles.mjs <before-folder> <after-folder>
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [before, after] = process.argv.slice(2);
let differences = 0;
for (const file of readdirSync(before).filter((name) => name.endsWith('.json')).sort()) {
  const a = JSON.parse(readFileSync(join(before, file), 'utf8'));
  let b;
  try { b = JSON.parse(readFileSync(join(after, file), 'utf8')); } catch { console.log(`${file}: missing after`); differences += 1; continue; }
  const keys = new Set([...Object.keys(a.styles), ...Object.keys(b.styles)]);
  for (const key of keys) {
    const left = a.styles[key];
    const right = b.styles[key];
    if (left === right) continue;
    differences += 1;
    if (differences > 200) continue;
    if (!left || !right) { console.log(`${file} ${key}: ${left ? 'gone' : 'new'}`); continue; }
    const l = left.split('|');
    const r = right.split('|');
    const changed = a.properties.map((name, i) => (l[i] === r[i] ? null : `${name}: ${l[i]} -> ${r[i]}`)).filter(Boolean);
    console.log(`${file} ${key}\n   ${changed.join('\n   ')}`);
  }
}
console.log(differences === 0 ? 'No difference.' : `${differences} differences.`);
process.exit(differences === 0 ? 0 : 1);
