import type { RecapView } from './story';
/**
 * The small pieces every slide of the recap is drawn from, as in the approved
 * mockup: a line that rises out of a mask, a bar that grows, a counter that
 * rolls. Each returns markup for the shadow stage (stage.css), and anything
 * that came from the account goes through `esc` first.
 */

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (text: string): string => text.replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** A line that rises out of its own mask. `c` adds a class (`i` makes it inline). */
export const mk = (html: string, delay: number, c = ''): string =>
  `<span class="mk ${c}" style="--t:${delay}"><span>${html}</span></span>`;

/**
 * A sentence that comes in a few words at a time, at the pace of reading: pairs of
 * plain words, and a highlighted part (<em> or <span>) as a group of its own.
 */
export function reveal(html: string, delay: number, gap = 150): string {
  const groups: string[] = [];
  let words: string[] = [];
  const flush = () => { if (words.length) { groups.push(words.join(' ')); words = []; } };
  for (const token of html.match(/<(em|span)\b[^>]*>[\s\S]*?<\/\1>|[^\s<]+/g) ?? []) {
    if (token.startsWith('<')) { flush(); groups.push(token); } else { words.push(token); if (words.length === 2) flush(); }
  }
  flush();
  return groups.map((group, i) => mk(group, delay + i * gap, 'i')).join(' ');
}

/** Any block that plays `cls` (fi, fo, sp, gx…) after `delay` ms. */
export const block = (cls: string, html: string, delay: number, style = ''): string =>
  `<div class="${cls}" style="--t:${delay};${style}">${html}</div>`;

/** A column of words that scrolls and settles on the last. */
export function reel(words: string[], o: { al?: string; t?: number; dur?: number; style?: string } = {}): string {
  return `<span class="reel ${o.al ?? ''}" style="--n:${words.length - 1};--t:${o.t ?? 0};--dur:${o.dur ?? 2000};${o.style ?? ''}"><span>${words.map((w) => `<span>${esc(w)}</span>`).join('')}</span></span>`;
}

/** Each digit rolls on its own and the rightmost stops first. */
export function odometer(text: string, delay: number, base = 900): string {
  const digits = text.replace(/\D/g, '').length;
  let out = '';
  let k = 0;
  for (const ch of text) {
    if (/\d/.test(ch)) {
      const column = Array.from({ length: 30 }, (_, r) => `<i>${r % 10}</i>`).join('');
      out += `<span class="odo" style="--to:${ch};--t:${delay};--dur:${base + (digits - 1 - k) * 320}"><span>${column}</span></span>`;
      k += 1;
    } else out += '<span style="display:inline-block;width:.22em"></span>';
  }
  return out;
}

/** A number that counts up on its own (the stage drives it). */
export const counter = (to: number, delay: number, dur = 1500, extra = ''): string =>
  `<span data-count="${to}" data-t="${delay}" data-dur="${dur}" ${extra}>0</span>`;

export interface BarOptions {
  max?: number; stag?: number; h?: string; gap?: string; w?: string; pk?: number; t2?: number; d?: number; r?: string;
  lab?: string[]; col?: ((i: number) => string) | null; tip?: (i: number, v: number) => string;
}

/** Bars that rise together with a small stagger; the leader takes the accent at t2. */
export function bars(values: number[], o: BarOptions = {}): string {
  const mx = o.max || Math.max(...values, 1);
  const stag = o.stag ?? 22;
  return `<div style="display:flex;align-items:flex-end;gap:${o.gap ?? '1cqi'};height:${o.h ?? '30cqi'};width:${o.w ?? '100%'};position:relative">${values.map((v, i) => {
    const pk = i === o.pk;
    return `<div style="flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:.8cqi;min-width:0"><div class="gy${pk ? ' pk' : ''}"${o.tip ? ` data-tip="${esc(o.tip(i, v))}"` : ''} style="--t:${(o.d ?? 0) + i * stag};--t2:${o.t2 ?? 0};width:100%;height:${Math.max(1.5, v / mx * 100)}%;border-radius:${o.r ?? '.8cqi'};background:${pk ? 'var(--accent)' : (o.col ? o.col(i) : 'var(--idle)')}"></div>${
      o.lab ? `<span class="${pk ? 'pkl' : ''}" style="--t2:${o.t2 ?? 0};font-size:2.1cqi;height:2.6cqi;line-height:2.6cqi;white-space:nowrap;color:${pk ? 'var(--accent-dark)' : 'var(--faint)'};font-weight:${pk ? 700 : 500}">${esc(o.lab[i] ?? '')}</span>` : ''}</div>`;
  }).join('')}</div>`;
}

/** Whole percentages of `values` that add up to 100 (the largest remainders round up). */
export function shares(values: number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (!total) return values.map(() => 0);
  const exact = values.map((v) => v / total * 100);
  const floor = exact.map(Math.floor);
  let left = 100 - floor.reduce((a, b) => a + b, 0);
  exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r).forEach(({ i }) => { if (left > 0) { floor[i] += 1; left -= 1; } });
  return floor;
}

export const flag = (color: string): string =>
  `<svg class="flag" viewBox="0 0 16 16"><path d="M3.5 14V2.5M3.5 3h8.6l-2 3 2 3H3.5" fill="${color}" stroke="${color}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;

/** The app's mark: a checked list. */
export function logo(size: string, ground = 'var(--accent)', mark = '#fff'): string {
  const cap = (x: number, y: number, w: number, h: number, o?: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" fill="${mark}"${o ? ` opacity="${o}"` : ''}/>`;
  return `<svg viewBox="0 0 512 512" style="width:${size};height:${size};flex:none;display:block"><rect width="512" height="512" rx="115" fill="${ground}"/><circle cx="150" cy="166" r="32" fill="${mark}"/><path d="M136 166l10 10 20-22" fill="none" stroke="${ground}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>${cap(206, 144, 160, 44)}<circle cx="150" cy="256" r="26" fill="none" stroke="${mark}" stroke-width="12"/>${cap(206, 234, 130, 44, .75)}<circle cx="150" cy="346" r="26" fill="none" stroke="${mark}" stroke-width="12"/>${cap(206, 324, 100, 44, .75)}</svg>`;
}

/** The person's picture, or their initial when there is none. */
export function avatar(url: string | null, initial: string, size: string, ring?: string): string {
  const shadow = ring ? `box-shadow:0 0 0 ${ring} #fff;` : '';
  if (url) return `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" style="width:${size};height:${size};border-radius:50%;object-fit:cover;flex:none;display:block;${shadow}">`;
  return `<span style="width:${size};height:${size};border-radius:50%;flex:none;display:grid;place-items:center;background:var(--accent);color:var(--on-accent);font-weight:700;font-size:calc(${size} * .45);${shadow}">${esc(initial)}</span>`;
}

/** The name of the streak shown, which only says "longest" when it is. */
export function streakTitle(s: NonNullable<RecapView['streak']>, L: (en: string, fr: string) => string, long: boolean): string {
  if (s.kind === 'active') return long ? L('Longest streak of active days', 'Plus longue série de jours actifs') : L('Longest streak', 'Plus longue série');
  if (s.which === 'current') return L('Current goal streak', 'Série d’objectif en cours');
  if (s.which === 'last') return L('Latest goal streak', 'Dernière série d’objectif');
  return L('Longest goal streak', 'Plus longue série d’objectif');
}

