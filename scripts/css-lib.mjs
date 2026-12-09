import fs from 'node:fs';

export const makeLib = (root) => {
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


// Which classes can sit on the same element? Those that share a className expression somewhere in src.
const together = new Map();
const filesOf = new Map();
const note = (c, f) => { if (!filesOf.has(c)) filesOf.set(c, new Set()); filesOf.get(c).add(f); };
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
    for (const a of arr) { note(a, file); for (const b of arr) link(a, b); }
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
const ancestorClasses = (sel) => {
  let s = sel;
  for (;;) { const m = /:(is|not|has|where|matches)\(/.exec(s); if (!m) break; const open = m.index + m[0].length - 1; s = s.slice(0, m.index) + s.slice(balanced(s, open) + 1); }
  s = s.replace(/\[[^\]]*\]/g, '');
  const compounds = s.trim().split(/\s*[>+~]\s*|\s+/);
  return compounds.slice(0, -1).flatMap((c) => [...c.matchAll(/\.([\w-]+)/g)].map((x) => x[1]));
};
const subjectTag = (sel) => {
  let s = sel;
  for (;;) { const m = /:(is|not|has|where|matches)\(/.exec(s); if (!m) break; const open = m.index + m[0].length - 1; s = s.slice(0, m.index) + s.slice(balanced(s, open) + 1); }
  s = s.replace(/\[[^\]]*\]/g, '');
  const last = s.trim().split(/\s*[>+~]\s*|\s+/).pop() || '';
  if (/:root/.test(last)) return 'html';
  return (/^[a-zA-Z][\w-]*/.exec(last) || [''])[0].toLowerCase();
};
const lastCompound = (sel) => {
  let s = sel.replace(/"[^"]*"|'[^']*'/g, '');
  s = s.replace(/\[[^\]]*\]/g, '');
  // Keep the text of :is()/:where()/:matches() arguments, drop :not()/:has().
  for (;;) {
    const m = /:(not|has)\(/.exec(s);
    if (!m) break;
    const open = m.index + m[0].length - 1; s = s.slice(0, m.index) + s.slice(balanced(s, open) + 1);
  }
  const compounds = s.trim().split(/\s*[>+~]\s*(?![^(]*\))|\s+(?![^(]*\))/);
  return compounds[compounds.length - 1] || '';
};
const looseSubject = (sel) => {
  const last = lastCompound(sel);
  const universal = !/:root/.test(last) && /^\*?$/.test(last.replace(/:(is|where|matches)\([^)]*\)/g, '').replace(/::?[\w-]+(\([^)]*\))?/g, '').trim());
  const alt = /:(is|where|matches)\(/.test(last);
  return { universal, alt };
};
const near = (x, y) => x === y || together.get(x)?.has(y) || [...(filesOf.get(x) || [])].some((f) => filesOf.get(y)?.has(f));
const allClasses = (sel) => [...sel.replace(/\[[^\]]*\]/g, '').matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
const canCoexist = (selA, selB) => {
  { const x = looseSubject(selA), y = looseSubject(selB); const loose = x.universal || y.universal || (x.alt && !subjectClasses(selA).length) || (y.alt && !subjectClasses(selB).length);
    if (loose) {
      const ca = allClasses(selA), cb = allClasses(selB);
      if (!ca.length || !cb.length) return process.env.TAGS === '1';
      const altCase = (x.alt && !subjectClasses(selA).length) || (y.alt && !subjectClasses(selB).length);
      const rel = altCase ? near : (p, q) => p === q || together.get(p)?.has(q);
      return ca.some((p) => cb.some((q) => rel(p, q)));
    }
  }
  const a = subjectClasses(selA), b = subjectClasses(selB);
  if (!a.length || !b.length) {
    // A tag-only subject (".x button"): same tag, or a class-bearing subject, and related ancestors.
    const ta = subjectTag(selA), tb = subjectTag(selB);
    if (ta && tb && ta !== tb) return false;
    const aa = ancestorClasses(selA).concat(a), bb = ancestorClasses(selB).concat(b);
    if (!aa.length || !bb.length) return process.env.TAGS === '1';
    return aa.some((x) => bb.some((y) => x === y || together.get(x)?.has(y)));
  }
  if (!a.every((x) => b.every((y) => x === y || together.get(x)?.has(y)))) return false;
  const aa = ancestorClasses(selA), bb = ancestorClasses(selB);
  if (aa.length && bb.length && !aa.some((x) => bb.some((y) => x === y || together.get(x)?.has(y)))) return false;
  return true;
};
return { balanced, splitTop, add, gt, maxS, spec, family, together, subjectClasses, canCoexist };
};
