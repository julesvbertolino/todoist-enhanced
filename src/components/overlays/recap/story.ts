import { bars, block, counter, esc, flag, mk, odometer, reveal, reel, shares, streakTitle } from './markup';
import { inkOn } from './ink';
import { bentoHtml } from './bento';

/**
 * The slides of the yearly recap, drawn as in the approved mockup
 * (docs/mockups/wrapped/annuel-retenu.html) from the person's own figures.
 *
 * `RecapView` is everything a slide may say; it is computed once, from the
 * history that was read, so this file only draws and never fetches.
 */

export interface RecapView {
  year: number;
  /** A quarter of that year (1 to 4): three months, no karma and no picture to share. */
  quarter?: number | null;
  /** The year is not over: figures cover January to `through`. */
  partial: boolean;
  /** Today's date, for a year in progress. */
  through: Date | null;
  total: number;
  /**
   * This year and the year before over the same dates, when there is something
   * fair to compare: from `since` (this year's date; null for 1 January, when
   * the account existed all of the year before) to the end of the year, or to
   * today's date in a year in progress.
   */
  comparison: { now: number; before: number; since: string | null } | null;
  elapsedDays: number;
  dayCounts: Map<string, number>;
  bestDay: { date: string; count: number } | null;
  /** Average per day for Monday to Sunday. */
  weekdayAverages: number[];
  months: number[];
  byHour: number[];
  projects: Array<{ name: string; count: number; color: string }>;
  /** P1 to P4 counts, or null when the history did not carry priorities. */
  priorities: number[] | null;
  /** The dashboard's focus score (0 to 100): the effort that went to what mattered. */
  focus: number | null;
  labels: Array<{ label: string; count: number; color: string }>;
  karma: { name: string; points: number; progress: number; from: number; to: number | null; nextName: string | null; remaining: number | null } | null;
  /** `which` tells which of Todoist's goal streaks it is: its longest ever, the current one or the one before. */
  streak: { count: number; start: string; end: string; kind: 'goal' | 'active'; which?: 'max' | 'current' | 'last' } | null;
  goal: { perDay: number; reached: number; days: boolean[] } | null;
  oldest: Array<{ title: string; days: number; added: string; done: string }>;
  /** Real task titles, for the scenery behind the numbers. */
  scene: Array<{ title: string; priority: number }>;
  user: { first: string; avatar: string | null };
  site: string;
  activeDays: number;
  /** Tasks excluded because Todoist did not say who completed them. */
  excluded: number;
}

export interface StoryEnv { fr: boolean; portrait: boolean }

/**
 * What this year is compared with, in words that name the stretch when it is
 * not the whole year before: "than from 15 September to 8 December 2025".
 */
export function comparedThan(v: Pick<RecapView, 'year' | 'quarter' | 'partial' | 'through' | 'comparison'>, L: (en: string, fr: string) => string, intl: string): string {
  const since = v.comparison?.since;
  if ('quarter' in v && v.quarter) return L('than the quarter before', 'qu’au trimestre précédent');
  if (!since) return v.partial ? L(`than at this point in ${v.year - 1}`, `qu’à la même date en ${v.year - 1}`) : L('than last year', 'que l’an dernier');
  const day = (month: number, date: number, year?: number) => new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) }).format(new Date(year ?? 2001, month, date));
  const from = day(Number(since.slice(5, 7)) - 1, Number(since.slice(8, 10)));
  const end = v.partial && v.through ? v.through : new Date(v.year, 11, 31);
  const to = day(end.getMonth(), end.getDate(), v.year - 1);
  return L(`than from ${from} to ${to}`, `que du ${from} au ${to}`);
}

export interface StorySlide {
  id: string;
  /** The opening sits on the accent. */
  wash?: boolean;
  /** What a screen reader gets in place of the drawing. */
  summary: string;
  html: string;
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const parseDay = (date: string) => new Date(`${date}T12:00:00`);

export function buildStory(v: RecapView, env: StoryEnv): StorySlide[] {
  const { fr, portrait } = env;
  const L = (en: string, french: string) => fr ? french : en;
  const intl = fr ? 'fr-FR' : 'en-GB';
  const nf = (n: number, digits = 0) => new Intl.NumberFormat(intl, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(digits ? n : Math.round(n));
  const pct = (n: number) => fr ? `${nf(n)}\u00a0%` : `${nf(n)}%`;
  /** French counts 0 and 1 in the singular. */
  const pl = (n: number, one: string, many: string) => (fr ? n < 2 : n === 1) ? one : many;
  const tasksOf = (n: number) => `${nf(n)} ${pl(n, L('task', 'tâche'), L('tasks', 'tâches'))}`;
  const daysOf = (n: number) => `${nf(n)} ${pl(n, L('day', 'jour'), L('days', 'jours'))}`;
  const weekday = (index: number, style: 'long' | 'short') => new Intl.DateTimeFormat(intl, { weekday: style }).format(new Date(2024, 0, 1 + index)).replace('.', '');
  const monthName = (index: number, style: 'long' | 'short' = 'long') => cap(new Intl.DateTimeFormat(intl, { month: style }).format(new Date(v.year, index, 1)).replace('.', ''));
  const hourText = (h: number) => fr ? `${h}\u00a0h` : `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
  const hourAxis = (h: number) => fr ? `${h % 24}h` : `${h % 12 || 12}${h % 24 < 12 ? 'am' : 'pm'}`;
  const letters = fr ? 'LMMJVSD' : 'MTWTFSS';
  const prioColor = (p: number) => p >= 4 ? 'var(--f1)' : p === 3 ? 'var(--f2)' : p === 2 ? 'var(--f3)' : 'var(--f4)';
  const day = (i: number) => v.scene[i % v.scene.length];
  const argmax = (a: number[]) => a.indexOf(Math.max(...a));
  const slides: StorySlide[] = [];
  const quarter = v.quarter ?? null;
  const firstMonth = quarter === null ? 0 : (quarter - 1) * 3;
  const monthCount = quarter === null ? 12 : 3;
  /** How the period is named on its own, and the one it is compared with. */
  const periodName = quarter === null ? String(v.year) : `${L('Q', 'T')}${quarter} ${v.year}`;
  const earlierName = quarter === null ? String(v.year - 1) : quarter === 1 ? `${L('Q', 'T')}4 ${v.year - 1}` : `${L('Q', 'T')}${quarter - 1} ${v.year}`;
  const dayLabel = (date: string, withYear = false) => new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}) }).format(parseDay(date));

  /* ---------- Opening: the months roll, the year lands ---------- */
  const months = Array.from({ length: monthCount }, (_, i) => monthName(firstMonth + i));
  slides.push({
    id: 'opening', wash: true,
    summary: quarter === null ? L(`Your ${v.year} in tasks.`, `Votre année ${v.year} en tâches.`) : L(`Your ${periodName} in tasks.`, `Votre trimestre ${periodName} en tâches.`),
    html: `<div class="c"><div class="mid" style="color:inherit;font-size:12cqi">${reel(months.concat([periodName]), { t: 200, dur: 2600, style: '--ease:cubic-bezier(.5,0,.15,1)' })}</div>${block('fi sub', quarter === null ? L('Your year in tasks', 'Votre année en tâches') : L('Your quarter in tasks', 'Votre trimestre en tâches'), 2900, 'margin-top:-2.2cqi')}</div>`,
  });

  /* ---------- Total: a carpet of real tasks, the count rolls ---------- */
  const bigCard = (i: number, t: number) => {
    const row = day(i);
    return `<div style="display:flex;align-items:center;gap:1.8cqi;background:var(--surface);border:1px solid var(--track);border-radius:1.8cqi;padding:0 2.2cqi;height:12.5cqi;box-sizing:border-box;box-shadow:0 .3cqi 1cqi rgba(0,0,0,.06)"><span class="ack tick" style="--c:${prioColor(row.priority)};--t:${t};width:4.2cqi;height:4.2cqi;border-radius:1.4cqi;margin:0"></span><span style="font-size:4cqi;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(row.title)}</span></div>`;
  };
  let carpet = '';
  for (let c = 0; c < 8; c += 1) {
    let column = '';
    for (let i = 0; i < 16; i += 1) column += bigCard(c * 5 + i * 3, Math.min(300 + (i * 6 + c) * 55, 3600));
    carpet += `<div style="width:48cqi;flex:none;display:flex;flex-direction:column;gap:2cqi;margin-top:${c % 2 ? -20 : 0}cqi">${column}</div>`;
  }
  const digits = nf(v.total).replace(/\D/g, '').length;
  const totalTail = quarter !== null ? L(`tasks completed in ${periodName}`, `tâches terminées au ${periodName}`) : v.partial ? L(`tasks completed so far in ${v.year}`, `tâches terminées depuis janvier ${v.year}`) : L(`tasks completed in ${v.year}`, `tâches terminées en ${v.year}`);
  // The scenery spreads over the whole screen, not only the stage; a soft veil keeps the figure readable.
  const field = 'position:absolute;left:50%;top:50%;width:400cqi;height:260cqi;margin:-130cqi 0 0 -200cqi';
  slides.push({
    id: 'total',
    summary: `${nf(v.total)} ${totalTail}.`,
    html: `<style>.dg2{transform:translateY(-44cqi)}.on .dg2{animation:dg2 3.4s cubic-bezier(.22,.7,.25,1) both .1s}@keyframes dg2{from{transform:translateY(0)}}</style><div aria-hidden="true" style="${field};transform:rotate(-16deg);opacity:.22"><div class="dg2" style="display:flex;gap:2.4cqi;padding-top:30cqi;justify-content:center">${carpet}</div></div><div aria-hidden="true" style="${field};background:radial-gradient(58cqi 38cqi at 50% 50%,color-mix(in srgb,var(--surface) 88%,transparent) 0%,color-mix(in srgb,var(--surface) 58%,transparent) 55%,transparent 100%)"></div><div class="c" style="gap:1cqi"><div class="big" style="font-size:${digits <= 3 ? 17 : digits <= 5 ? 14 : 11}cqi;line-height:1.1">${odometer(nf(v.total), 300, 2600)}</div>${block('fi', `<span style="font-size:3.6cqi;font-weight:600">${esc(totalTail)}</span>`, 2800)}</div>`,
  });

  /* ---------- Comparison: a balance of task cards ---------- */
  if (v.comparison) {
    const P = v.comparison.before;
    const T = v.comparison.now;
    const delta = (T - P) / P;
    const rounded = Math.round(Math.abs(delta) * 100);
    const times = T / P;
    const timesText = new Intl.NumberFormat(intl, { maximumFractionDigits: times < 10 ? 1 : 0 }).format(times);
    const than = comparedThan(v, L, intl);
    const text = T === P
      ? L(`<em>Exactly the same</em> ${than}`, `<em>Exactement autant</em> ${than}`)
      : Math.abs(delta) < .03
      ? L(`<em>About the same</em> ${than}, within ${Math.max(1, rounded)}%`, `<em>Autant</em> ${than}, à ${Math.max(1, rounded)}\u00a0% près`)
      : times >= 2
        ? L(`That’s <em>${timesText} times as many</em> tasks ${than}`, `C’est <em>${timesText} fois plus</em> de tâches ${than}`)
        : delta > 0
          ? L(`That’s <em>${rounded}% more</em> ${than}`, `C’est <em>${rounded}\u00a0% de plus</em> ${than}`)
          : L(`<em>${rounded}% less</em> ${than}. ${quarter === null ? 'A calmer year.' : 'A calmer quarter.'}`, `<em>${rounded}\u00a0% de moins</em> ${than}. ${quarter === null ? 'Une année plus calme.' : 'Un trimestre plus calme.'}`);
    const top = Math.max(P, T);
    const unit = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000].find((u) => top / u <= 12) ?? 100000;
    const angle = Math.max(-9, Math.min(9, delta * 48));
    const mL = Math.max(1, Math.round(P / unit));
    const mR = Math.max(1, Math.round(T / unit));
    // The old year is on the scale first; the new year's cards then fall one by one and tip it.
    const leftEnd = 250 + (mL - 1) * 70 + 600;
    const rightStart = leftEnd + 400;
    const step = Math.max(140, Math.min(380, 2400 / mR));
    const tEnd = Math.round(rightStart + (mR - 1) * step + 650);
    const start = -Math.min(9, Math.max(4, Math.abs(angle) + 3));
    const dyOf = (a: number) => Math.tan(a * Math.PI / 180) * 70;
    const stops: Array<{ at: number; a: number }> = [{ at: 0, a: 0 }, { at: leftEnd, a: start }, { at: rightStart + 200, a: start }];
    for (let i = 0; i < mR; i += 1) stops.push({ at: rightStart + i * step + 520, a: start + (angle - start) * ((i + 1) / mR) });
    const total = stops[stops.length - 1].at + 200;
    const keyframes = (name: string, f: (a: number) => string) => `@keyframes ${name}{${stops.map((st) => `${(st.at / total * 100).toFixed(2)}%{transform:${f(st.a)};animation-timing-function:cubic-bezier(.34,1.35,.64,1)}`).join('')}100%{transform:${f(angle)}}}`;
    const weights = (n: number, x: number, acc: boolean, base: number, gap: number) => {
      let out = '';
      for (let i = 0; i < n; i += 1) {
        const cx = x - 17.6 + (i % 3) * 11.8;
        const cy = 50.6 - Math.floor(i / 3) * 5.2;
        out += `<g class="dot" style="--t:${Math.round(base + i * gap)};transform-origin:${cx + 5.5}px ${cy + 2}px"><rect x="${cx}" y="${cy}" width="11" height="4.4" rx="1.1" fill="var(--surface)" stroke="var(--idle)" stroke-width=".5"/><circle cx="${cx + 2.1}" cy="${cy + 2.2}" r="1.1" fill="${acc ? 'var(--accent)' : 'var(--faint)'}"/><rect x="${cx + 4}" y="${cy + 1.7}" width="5.4" height="1" rx=".5" fill="var(--idle)"/></g>`;
      }
      return out;
    };
    /* SVG user units: the drawing scales with the stage, so the text must not also scale with it. */
    const axis = portrait ? 5.4 : 8.3;
    // The year is the label, in bold; the figure under it is smaller and plain.
    const label = (x: number, name: string, n: number, acc: boolean, at: number) => `<text class="fo" style="--t:${at}" x="${x}" y="80" text-anchor="middle" font-size="${axis}" font-weight="800" fill="${acc ? 'var(--accent-dark)' : 'var(--text)'}">${name}</text><text class="fo" style="--t:${at + 150}" x="${x}" y="89.5" text-anchor="middle" font-size="${axis * .8}" font-weight="450" fill="var(--muted)">${nf(n)}</text>`;
    const balance = `<style>.bm{transform-origin:100px 30px}.on .bm{animation:tilt ${total}ms both}.on .pL{animation:pL ${total}ms both}.on .pR{animation:pR ${total}ms both}${keyframes('tilt', (a) => `rotate(${a.toFixed(2)}deg)`)}${keyframes('pL', (a) => `translateY(${(-dyOf(a)).toFixed(2)}px)`)}${keyframes('pR', (a) => `translateY(${dyOf(a).toFixed(2)}px)`)}</style>`
      + `<svg viewBox="0 0 200 96" style="width:${portrait ? '92cqi' : '60cqi'}"><path d="M100 30V92M82 92h36" stroke="var(--idle)" stroke-width="3" stroke-linecap="round"/><g class="bm"><line x1="30" y1="30" x2="170" y2="30" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/></g><circle cx="100" cy="30" r="4" fill="var(--text)"/>`
      + `<g class="pL"><path d="M30 30L14 56M30 30L46 56" stroke="var(--idle)" stroke-width="1"/><path d="M10 56h40a20 8 0 0 1-40 0z" fill="var(--idle)"/>${weights(mL, 30, false, 250, 70)}${label(30, earlierName, P, false, 250)}</g>`
      + `<g class="pR"><path d="M170 30L154 56M170 30L186 56" stroke="var(--idle)" stroke-width="1"/><path d="M150 56h40a20 8 0 0 1-40 0z" fill="var(--accent-soft)"/>${weights(mR, 170, true, rightStart, step)}${label(170, periodName, T, true, tEnd - 200)}</g></svg>`;
    slides.push({
      id: 'comparison',
      summary: `${v.comparison.since || v.partial ? L('Over the same dates', 'Sur la même période') + ', ' : ''}${periodName}: ${nf(T)}, ${earlierName}: ${nf(P)}.`,
      html: `<div class="c" style="gap:.6cqi"><div class="ttl" style="margin-bottom:1cqi">${reveal(text, tEnd - 100)}</div><div style="margin-top:2cqi">${balance}</div></div>`,
    });
  }

  /* ---------- Daily rhythm: today's list, ticked off one by one ---------- */
  {
    const avg = v.total / Math.max(1, v.elapsedDays);
    const decimals = avg < 10 ? 1 : 0;
    const n = Math.max(1, Math.round(avg));
    const rows = Math.min(n, n > 15 ? 24 : n);
    const times: number[] = [];
    let cur = 400;
    let dt = n <= 3 ? 1100 : n <= 6 ? 760 : 470;
    for (let i = 0; i < rows; i += 1) {
      times.push(cur);
      if (i >= 2) dt = Math.max(n > 15 ? 40 : 120, dt * (n > 15 ? .72 : n <= 6 ? .94 : .8));
      cur += dt;
    }
    let end = cur;
    const cutoff = n <= 6 ? 6800 : 4200;
    if (end > cutoff) {
      const f = (cutoff - 400) / (end - 400);
      for (let i = 0; i < times.length; i += 1) times[i] = 400 + (times[i] - 400) * f;
      end = cutoff;
    }
    const list = times.map((t, i) => {
      const row = day(i);
      return `<div class="fold8" style="--t:${Math.round(t)}"><div style="display:flex;align-items:center;gap:1.3cqi;background:var(--surface);border-radius:1.2cqi;padding:0 1.6cqi;height:5.6cqi;box-shadow:0 .15cqi .5cqi rgba(0,0,0,.06)"><span class="ack tick" style="--c:${prioColor(row.priority)};--t:${Math.round(t)}"></span><span class="at2" style="--t:${Math.round(t)};font-size:2.2cqi;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(row.title)}</span></div></div>`;
    }).join('');
    const panelEnd = Math.round(end);
    // The figure goes up with each task that is ticked, and lands on the exact average with the last one.
    const shown = Math.round(avg * 10 ** decimals) / 10 ** decimals;
    const steps = times.map((t, i) => `${Math.round(t) + 140}:${i === times.length - 1 ? shown : Math.max(1, Math.round(n * (i + 1) / times.length))}`).join(';');
    slides.push({
      id: 'daily',
      summary: `${L('On an average day, you completed', 'Chaque jour, en moyenne, vous avez terminé')} ${nf(avg, decimals)} ${pl(avg, L('task', 'tâche'), L('tasks', 'tâches'))}.`,
      html: `<div class="c ${portrait ? '' : 'l '}" style="${portrait ? 'bottom:56%;padding-bottom:0' : 'left:50%;padding-left:6cqi'};justify-content:center;gap:.4cqi">${block('fi ttl', L('That’s an average of', 'Soit en moyenne'), 0)}<div class="big" style="font-size:15cqi">${counter(shown, 400, panelEnd - 400, `data-steps="${steps}" data-dec="${decimals}"`)}</div>${block('fi ttl', L('tasks every day', 'tâches par jour'), 300, 'color:var(--muted)')}</div>`
        + `<div class="sp" style="--t:0;position:absolute;${portrait ? 'left:6cqi;right:6cqi;top:48%;bottom:6cqi' : 'left:8cqi;top:6cqi;bottom:6cqi;width:40cqi'};background:var(--surface-2);border-radius:2cqi;display:flex;flex-direction:column;overflow:hidden"><div style="display:flex;justify-content:space-between;align-items:baseline;padding:1.8cqi 2cqi 1.2cqi"><b style="font-size:2.4cqi">${L('Today', 'Aujourd’hui')}</b><span class="tiny">${tasksOf(n)}</span></div><div style="flex:1;overflow:hidden;padding:0 1.6cqi">${list}</div>${block('fi', L('All done for today', 'Tout est fait pour aujourd’hui'), panelEnd + 200, 'position:absolute;left:0;right:0;top:45%;text-align:center;font-size:2.3cqi;color:var(--muted)')}</div>`,
    });
  }

  /* ---------- Busiest day: the whole year, one record ---------- */
  if (v.bestDay) {
    const best = v.bestDay;
    const peak = Math.max(1, best.count);
    const colourEnd = 700 + 366 * 4;
    // A selector visits a few of the strongest days, then settles on the busiest.
    const runnersUp = [...v.dayCounts.entries()].filter(([date, n]) => n > 0 && date !== best.date && !(v.partial && v.through !== null && parseDay(date) > v.through)).sort((a, b) => b[1] - a[1]).slice(0, 4).reverse();
    const visit = new Map(runnersUp.map(([date], k) => [date, colourEnd + 400 + k * 520]));
    const recordAt = colourEnd + 400 + runnersUp.length * 520;
    const dateWords = new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'long' }).format(parseDay(best.date));
    const recordMonth = Number(best.date.slice(5, 7)) - 1;
    let idx = 0;
    const cals = Array.from({ length: monthCount }, (_, offset) => {
      const m = firstMonth + offset;
      const head = letters.split('').map((c) => `<span style="font-size:${portrait ? 1.9 : 1.1}cqi;color:var(--faint);text-align:center;line-height:1.5">${c}</span>`).join('');
      const pad = '<i></i>'.repeat((new Date(v.year, m, 1).getDay() + 6) % 7);
      const count = new Date(v.year, m + 1, 0).getDate();
      let cells = '';
      for (let d = 1; d <= count; d += 1, idx += 1) {
        const key = `${v.year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const n = v.dayCounts.get(key) ?? 0;
        const future = v.partial && v.through !== null && new Date(v.year, m, d) > v.through;
        if (key === best.date) cells += `<span class="rec5" style="--tr:${recordAt};aspect-ratio:1;border-radius:.4cqi;background:var(--track);position:relative"><b class="bub5">${tasksOf(best.count)}</b></span>`;
        else {
          const a = Math.round(10 + 70 * (n / peak) ** 1.4);
          // The calendar is there first; the colour then fills in, day after day.
          cells += n
            ? `<span class="pt${visit.has(key) ? ' cd' : ''}" style="--t:${700 + idx * 4};${visit.has(key) ? `--tc:${visit.get(key)};` : ''}--c:color-mix(in srgb,var(--accent) ${a}%,var(--track));aspect-ratio:1;border-radius:.4cqi;background:var(--track);${future ? 'opacity:.35' : ''}"></span>`
            : `<span style="aspect-ratio:1;border-radius:.4cqi;background:var(--track);${future ? 'opacity:.35' : ''}"></span>`;
        }
      }
      return `<div style="display:flex;flex-direction:column;gap:.7cqi;min-width:0"><span style="font-size:${portrait ? 3.2 : 1.8}cqi;font-weight:650;color:${m === recordMonth ? 'var(--accent-dark)' : 'var(--muted)'}">${monthName(m, 'short')}</span><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:.35cqi">${head}${pad}${cells}</div></div>`;
    }).join('');
    slides.push({
      id: 'record',
      summary: `${L('Your busiest day was', 'Votre plus grosse journée :')} ${new Intl.DateTimeFormat(intl, { weekday: 'long', day: 'numeric', month: 'long' }).format(parseDay(best.date))}${L(', with ', ', avec ')}${tasksOf(best.count)}.`,
      html: `<div class="c" style="gap:2.2cqi;padding:4cqi 7cqi"><div style="display:flex;flex-direction:column;align-items:center;gap:.4cqi"><div class="mid" style="font-size:7.2cqi;font-weight:820;white-space:nowrap">${mk(esc(cap(new Intl.DateTimeFormat(intl, { weekday: 'long' }).format(parseDay(best.date))) + ' ' + dateWords), 200)}</div><div style="font-size:3.4cqi;font-weight:600;color:var(--muted)">${reveal(quarter === null ? L('was your busiest day of the year', 'a été votre plus grosse journée de l’année') : L('was your busiest day of the quarter', 'a été votre plus grosse journée du trimestre'), 900)}</div></div><div class="fo" style="--t:0;display:grid;grid-template-columns:repeat(${portrait || quarter !== null ? 3 : 6},1fr);gap:2.4cqi 2cqi;width:${quarter === null || portrait ? '100%' : '64%'}">${cals}</div></div>`,
    });
  }

  /* ---------- Busiest weekday ---------- */
  {
    const avgs = v.weekdayAverages;
    const pk = argmax(avgs);
    const mx = Math.max(...avgs, 1);
    // Whole numbers stay whole: 5, not 5.0.
    const fmt = (n: number) => new Intl.NumberFormat(intl, { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n);
    const name = fr ? `le ${weekday(pk, 'long')}` : cap(weekday(pk, 'long'));
    const lands = 3300;
    const title = `<div class="ttl" style="font-size:4.6cqi;max-width:88%">${reveal(L('Every week, your most productive day is', 'Chaque semaine, votre jour le plus productif est'), 200)} ${mk(`<em>${esc(name)}</em>`, lands, 'i')}</div>`;
    // Fixed rows for the figure, the bar and the day: nothing is squeezed. The bars rise one by one; the leader takes its colour last.
    const cols = avgs.map((n, i) => {
      const isPk = i === pk;
      const at = 900 + i * 260;
      const figure = `<span class="fi" style="--t:${at + 500};display:block"><span class="${isPk ? 'pkl' : ''}" style="--t2:${lands};display:block;font-size:${isPk ? 2.6 : 2.1}cqi;font-weight:${isPk ? 780 : 600};color:${isPk ? 'var(--accent-dark)' : 'var(--muted)'}">${fmt(n)}</span></span>`;
      return `<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:.8cqi;min-width:0"><div style="flex:none;height:3.4cqi;display:flex;align-items:center">${figure}</div><div class="gy${isPk ? ' pk' : ''}" style="--t:${at};--t2:${lands};flex:none;width:100%;height:${Math.max(1.2, n / mx * 20)}cqi;border-radius:1.2cqi;background:${isPk ? 'var(--accent)' : 'var(--idle)'}"></div><span class="${isPk ? 'pkl' : ''}" style="--t2:${lands};flex:none;font-size:2.1cqi;height:2.6cqi;line-height:2.6cqi;color:${isPk ? 'var(--accent-dark)' : 'var(--faint)'};font-weight:${isPk ? 700 : 500}">${cap(weekday(i, 'short'))}</span></div>`;
    }).join('');
    slides.push({
      id: 'weekday',
      summary: `${L('Every week, your most productive day is', 'Chaque semaine, votre jour le plus productif est')} ${weekday(pk, 'long')}.`,
      html: `<div class="c" style="gap:3cqi">${title}<div style="width:${portrait ? '100%' : '72%'};display:flex;align-items:flex-end;gap:2.4cqi;height:30cqi">${cols}</div>${block('fi', L('Tasks completed on average per day of the week', 'Tâches terminées en moyenne par jour de la semaine'), lands + 600, 'font-size:1.8cqi;color:var(--faint);margin-top:3cqi')}</div>`,
    });
  }

  /* ---------- Peak hour ---------- */
  {
    const night = v.byHour.slice(0, 6).reduce((a, b) => a + b, 0) / Math.max(1, v.total) > .02;
    const lo = night ? 0 : 6;
    const hours = v.byHour.slice(lo);
    const pkHour = argmax(v.byHour);
    const pk = Math.max(0, pkHour - lo);
    const axis = hours.map((_, i) => (i + lo) % 3 === 0 ? hourAxis(i + lo === 0 ? 0 : i + lo) : '');
    const chart = bars(hours, { pk, t2: 2800, d: 900, stag: 45, gap: '.5cqi', h: '26cqi', r: '.6cqi', lab: axis, tip: (i, n) => `${hourText(i + lo)} · ${tasksOf(n)}` });
    // The sentence is there from the start, the hour already in the accent; the bars then grow and its own bar takes the colour.
    const title = `<div class="ttl" style="font-size:4.8cqi;${portrait ? '' : 'white-space:nowrap'}">${reveal(`<em>${esc(hourText(pkHour))}</em> ${L('is your peak hour', 'est votre heure de pointe')}`, 300)}</div>`;
    slides.push({
      id: 'hour',
      summary: `${hourText(pkHour)} ${L('is your peak hour', 'est votre heure de pointe')}.`,
      html: `<div class="c" style="gap:4cqi">${title}<div style="width:${portrait ? '100%' : '78%'}">${chart}</div></div>`,
    });
  }

  /* ---------- Projects ---------- */
  {
    const named = v.projects.filter((p) => p.name !== '—');
    const top = named.slice(0, 4);
    const rest = v.total - top.reduce((a, p) => a + p.count, 0);
    // Each project keeps its own colour; two projects of the same colour are told apart by a lighter tone.
    const used = new Set<string>();
    const tone = (hex: string) => {
      let out = hex;
      for (let k = 1; used.has(out); k += 1) out = `color-mix(in srgb,${hex} ${Math.max(30, 100 - k * 30)}%,var(--surface))`;
      used.add(out);
      return out;
    };
    const list = [...top.map((p) => ({ n: p.name, c: p.count, color: tone(p.color) })), ...(rest > 0 ? [{ n: top.length ? L('Other projects', 'Autres projets') : L('Projects', 'Projets'), c: rest, color: 'var(--idle)' }] : [])];
    if (top.length) {
      const share = shares(list.map((p) => p.c));
      const items = list.map((p, i) => ({ ...p, s: share[i] }));
      const C = 2 * Math.PI * 40;
      let off = 0;
      let arcs = '';
      // One segment after the other: each starts when the one before has finished, and its row of the list appears with it.
      let at = 400;
      const timing: Array<{ at: number; d: number }> = [];
      items.forEach((p, i) => {
        const d = Math.round(450 + Math.max(0, p.s) * 9);
        timing.push({ at, d });
        if (p.s > 0) {
          const len = Math.max(.5, p.s / 100 * C - 1.5);
          arcs += `<circle class="arc" style="--t:${at};--d:${d}" cx="50" cy="50" r="40" fill="none" stroke="${p.color}" stroke-width="9" stroke-dasharray="${len} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 50 50)"/>`;
          off += p.s / 100 * C;
        }
        at += d + 120;
        void i;
      });
      const ring = `<svg viewBox="0 0 100 100" style="width:${portrait ? '56cqi' : '34cqi'};flex:none"><circle cx="50" cy="50" r="40" fill="none" stroke="var(--track)" stroke-width="9"/>${arcs}</svg>`;
      const legend = items.map((p, i) => `<div class="fi" style="--t:${timing[i].at};display:flex;gap:1.4cqi;align-items:center;font-size:${portrait ? 3.6 : 2.2}cqi"><i style="width:1.8cqi;height:1.8cqi;border-radius:50%;background:${p.color};flex:none"></i><span style="flex:1;font-weight:${i === 0 ? 650 : 400};overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.n)}</span><b style="color:${i === 0 ? 'var(--text)' : 'var(--muted)'};font-weight:${i === 0 ? 700 : 600};width:7cqi;text-align:right;white-space:nowrap">${pct(p.s)}</b></div>`).join('');
      slides.push({
        id: 'project',
        summary: `${items[0].n} ${L('was your biggest project', 'a été votre plus gros projet')}: ${pct(items[0].s)}.`,
        html: `<div class="c l" style="flex-direction:${portrait ? 'column' : 'row'};align-items:center;gap:${portrait ? 4 : 7}cqi">${ring}<div style="display:flex;flex-direction:column;gap:2.2cqi;flex:1;min-width:0;width:100%"><div class="ttl" style="font-size:4.4cqi">${reveal(`<span style="color:${items[0].color}">${esc(items[0].n)}</span> ${L('was your biggest project', 'a été votre plus gros projet')}`, 300)}</div><div style="display:flex;flex-direction:column;gap:.9cqi">${legend}</div></div></div>`,
      });
    }
  }

  /* ---------- Priorities: the title, then one bar in four segments and its key ---------- */
  if (v.priorities && v.focus !== null) {
    const share = shares(v.priorities);
    const names = [L('Priority 1', 'Priorité 1'), L('Priority 2', 'Priorité 2'), L('Priority 3', 'Priorité 3'), L('No priority', 'Sans priorité')];
    const colors = ['var(--f1)', 'var(--f2)', 'var(--f3)', 'var(--f4)'];
    const bar = share.map((sh, i) => `<div class="gx" style="--t:${700 + i * 450};flex:${Math.max(sh, .01)};height:7cqi;border-radius:1.4cqi;background:${colors[i]}"></div>`).join('');
    // The key sits right under the bar, one column per priority.
    const key = share.map((sh, i) => `<div class="fi" style="--t:${900 + i * 450};display:flex;flex-direction:column;align-items:center;gap:.2cqi;font-size:${portrait ? 2.8 : 2.2}cqi;line-height:1.3;text-align:center"><b style="font-size:${portrait ? 3.6 : 3}cqi">${pct(sh)}</b><span style="display:flex;align-items:center;gap:.7cqi;color:var(--muted);white-space:nowrap">${flag(colors[i])}${esc(names[i])}</span></div>`).join('');
    slides.push({
      id: 'priority',
      summary: `${pct(v.focus)} ${L('of your tasks were important (priority 1 or 2).', 'de vos tâches étaient importantes (priorité 1 ou 2).')}`,
      html: `<div class="c" style="gap:3.4cqi"><div class="ttl">${reveal(`<em>${pct(v.focus)}</em> ${L('of your tasks were important', 'de vos tâches étaient importantes')}`, 200)}</div><div style="width:${portrait ? '100%' : '78%'};display:flex;flex-direction:column;gap:1.6cqi"><div style="display:flex;gap:.6cqi;width:100%">${bar}</div><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1cqi">${key}</div></div>${block('fi tiny', L('Priority 1 or 2', 'Priorité 1 ou 2'), 3000, 'font-size:1.8cqi')}</div>`,
    });
  }

  /* ---------- Labels: a loose cloud, the size says how much ---------- */
  if (v.labels.length >= 3) {
    const tags = v.labels.slice(0, 12);
    const mx = tags[0].count;
    const boxW = portrait ? 92 : 84;
    const boxH = portrait ? 72 : 36;
    type Spot = { x: number; y: number; w: number; h: number };
    const placed: Spot[] = [];
    const sized = tags.map((t) => {
      const s = Math.sqrt(t.count / mx);
      const font = Math.min(1.9 + s * 3.2, boxW * .8 / ((t.label.length + String(t.count).length + 3) * .56));
      const padX = 1.2 + s * 1.8;
      const padY = .5 + s * 1.0;
      return { t, s, font, padX, padY, w: (t.label.length + String(t.count).length + 3) * font * .56 + padX * 2, h: font * 1.5 + padY * 2 };
    });
    // Each chip takes the first free spot on a spiral around the middle, widest first.
    const spots = sized.map((chip, index) => {
      for (let step = 0; step < 900; step += 1) {
        const angle = step * 2.399 + index;
        const radius = Math.sqrt(step) * 1.5;
        const x = boxW / 2 + Math.cos(angle) * radius * (portrait ? 1.3 : 2.1);
        const y = boxH / 2 + Math.sin(angle) * radius * (portrait ? 2.2 : 1.1);
        const rect = { x: x - chip.w / 2, y: y - chip.h / 2, w: chip.w, h: chip.h };
        const inside = rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= boxW && rect.y + rect.h <= boxH;
        const free = placed.every((o) => rect.x + rect.w + .8 <= o.x || o.x + o.w + .8 <= rect.x || rect.y + rect.h + .8 <= o.y || o.y + o.h + .8 <= rect.y);
        if (inside && free) { placed.push(rect); return { x, y }; }
      }
      return null;
    });
    const chips = sized.map((chip, i) => {
      const at = spots[i];
      if (!at) return '';
      const top = i === 0;
      const bg = top ? chip.t.color : `color-mix(in srgb,${chip.t.color} 20%,var(--surface))`;
      const fg = top ? inkOn(chip.t.color.startsWith('#') ? chip.t.color : '#808080') : 'var(--text)';
      return `<span class="chip sp" data-depth="${5 + (i * 7) % 9}" style="--t:${300 + i * 110};position:absolute;left:${at.x}cqi;top:${at.y}cqi;translate:calc(-50% + var(--px,0px)) calc(-50% + var(--py,0px));transition:translate ${(.35 + (i * 37 % 7) / 10).toFixed(2)}s ease-out;font-size:${chip.font.toFixed(2)}cqi;padding:${chip.padY.toFixed(2)}cqi ${chip.padX.toFixed(2)}cqi;background:${bg};color:${fg}">@${esc(chip.t.label)} <span style="opacity:.65;font-weight:500">${nf(chip.t.count)}</span></span>`;
    }).join('');
    slides.push({
      id: 'tag',
      summary: `${L('Your favourite label is', 'Votre étiquette fétiche est')} @${tags[0].label}.`,
      html: `<div class="c" style="gap:3cqi"><div class="ttl">${reveal(L('Your favourite label:', 'Votre étiquette fétiche :'), 0)}<span class="mk i" style="--t:1300"><span>&nbsp;<em>@${esc(tags[0].label)}</em></span></span></div><div style="position:relative;width:${boxW}cqi;height:${boxH}cqi;flex:none">${chips}</div></div>`,
    });
  }

  /* ---------- Karma, streak and goal ---------- */
  {
    const k = v.karma;
    const cards: string[] = [];
    const cardHtml = (t: number, lab: string, val: string, sub: string, vis: string, right = '') =>
      `<div class="sp" style="--t:${t};background:var(--surface-2);border-radius:2.2cqi;padding:2.4cqi 2.8cqi;display:flex;flex-direction:column;justify-content:space-between;gap:1.6cqi;min-width:0"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:2cqi"><div style="display:flex;flex-direction:column;gap:.6cqi;min-width:0"><span style="font-size:2cqi;color:var(--muted);font-weight:600">${esc(lab)}</span><b style="font-size:3.8cqi;letter-spacing:-.04em;line-height:1">${esc(val)}</b><span style="font-size:1.8cqi;color:var(--muted)">${esc(sub)}</span></div>${right}</div>${vis ? `<div>${vis}</div>` : ''}</div>`;
    if (k) {
      const left = k.nextName && k.remaining !== null
        ? L(`${nf(k.remaining)} more ${pl(k.remaining, 'point', 'points')} to ${k.nextName}`, `Encore ${nf(k.remaining)} ${pl(k.remaining, 'point', 'points')} avant ${k.nextName}`)
        : L('The highest rank', 'Le rang le plus élevé');
      const rail = k.to !== null ? `<div style="flex:1;max-width:48%"><div style="height:1.1cqi;border-radius:1cqi;background:var(--track);overflow:hidden"><div class="gx" style="--t:1300;height:100%;width:${k.progress}%;background:var(--accent)"></div></div><div style="display:flex;justify-content:space-between;font-size:1.7cqi;color:var(--faint);margin-top:.8cqi"><span>${nf(k.from)}</span><span>${esc(k.nextName ?? '')} · ${nf(k.to)}</span></div><div style="font-size:1.9cqi;font-weight:600;margin-top:.6cqi;text-align:right">${esc(left)}</div></div>` : `<div style="font-size:1.9cqi;font-weight:600;text-align:right">${esc(left)}</div>`;
      cards.push(`<div class="sp" style="--t:800;background:var(--surface-2);border-radius:2.2cqi;padding:2.6cqi 3cqi;display:flex;flex-direction:column;gap:1.4cqi;min-width:0;grid-column:1/-1"><div style="display:flex;justify-content:space-between;align-items:flex-end;gap:3cqi"><div style="display:flex;flex-direction:column;gap:.5cqi"><span style="font-size:2cqi;color:var(--muted);font-weight:600">${L('Rank', 'Rang')}</span><b style="font-size:5.2cqi;letter-spacing:-.04em;line-height:1;color:var(--accent-dark)">${esc(k.name)}</b><span style="font-size:1.9cqi;color:var(--muted)">${nf(k.points)} ${pl(k.points, L('karma point', 'point de karma'), L('karma points', 'points de karma'))}</span></div>${rail}</div></div>`);
    }
    if (v.streak) {
      const s = v.streak;
      const startDate = parseDay(s.start);
      const t0 = 1700;
      // A small mark of the run: one square a day while it fits, one a week beyond.
      const squares = s.count <= 21 ? s.count : Math.ceil(s.count / 7);
      const cells = Array.from({ length: Math.min(squares, 60) }, (_, i) => `<i class="dot" style="--t:${t0 + i * Math.max(15, Math.min(60, 900 / squares))};display:block;width:1.5cqi;height:1.5cqi;border-radius:.45cqi;background:var(--accent)"></i>`).join('');
      const vis = `<div style="display:flex;flex-wrap:wrap;gap:.45cqi">${cells}</div>`;
      const sameMonth = startDate.getMonth() === parseDay(s.end).getMonth() && startDate.getFullYear() === parseDay(s.end).getFullYear();
      const range = sameMonth
        ? (fr ? `du ${startDate.getDate()} au ${dayLabel(s.end)}` : `${startDate.getDate()}–${dayLabel(s.end)}`)
        : (fr ? `du ${dayLabel(s.start, startDate.getFullYear() !== parseDay(s.end).getFullYear())} au ${dayLabel(s.end, true)}` : `${dayLabel(s.start, true)} – ${dayLabel(s.end, true)}`);
      cards.push(cardHtml(1300, streakTitle(s, L, true), daysOf(s.count), range, vis));
    }
    if (v.goal && v.goal.days.length) {
      const g = v.goal;
      const share = Math.round(g.reached / g.days.length * 100);
      const C = 2 * Math.PI * 40;
      const ring = `<div style="position:relative;width:9cqi;flex:none"><svg viewBox="0 0 100 100" style="width:9cqi;flex:none"><circle cx="50" cy="50" r="40" fill="none" stroke="var(--track)" stroke-width="11"/><circle class="rg11" cx="50" cy="50" r="40" fill="none" stroke="var(--accent)" stroke-width="11" stroke-linecap="round" stroke-dasharray="${g.reached / g.days.length * C} ${C}" transform="rotate(-90 50 50)" style="--t:2100"/></svg><b style="position:absolute;inset:0;display:grid;place-items:center;font-size:2.1cqi">${pct(share)}</b></div>`;
      cards.push(cardHtml(1700, L('Goal reached', 'Objectif atteint'), daysOf(g.reached), L(`out of ${nf(g.days.length)}, at ${nf(g.perDay)} ${pl(g.perDay, 'task', 'tasks')} or more`, `sur ${nf(g.days.length)}, à ${nf(g.perDay)} ${pl(g.perDay, 'tâche', 'tâches')} ou plus`), '', ring));
    }
    if (cards.length) {
      slides.push({
        id: 'karma',
        summary: `${quarter === null ? L('Your karma and consistency', 'Votre karma et votre régularité') : L('Your consistency', 'Votre régularité')}${k ? `: ${k.name}, ${nf(k.points)} ${pl(k.points, L('point', 'point'), L('points', 'points'))}` : ''}${v.streak ? `. ${streakTitle(v.streak, L, false)}: ${daysOf(v.streak.count)}` : ''}${v.goal ? `. ${L('Goal reached', 'Objectif atteint')}: ${daysOf(v.goal.reached)}` : ''}.`,
        html: `<div class="c l" style="gap:2cqi;padding:4.5cqi 7cqi"><div class="ttl" style="font-size:4.2cqi">${reveal(quarter === null ? L('Your karma and consistency', 'Votre karma et votre régularité') : L('Your consistency', 'Votre régularité'), 100)}</div><div style="display:grid;grid-template-columns:${cards.length === 1 || portrait ? '1fr' : '1fr 1fr'};gap:1.6cqi;width:100%">${cards.join('')}</div></div>`,
      });
    }
  }

  /* ---------- The oldest tasks, finally ticked ---------- */
  const waits = v.oldest.filter((o) => o.days > 0);
  if (waits.length) {
    const mx = Math.max(...waits.map((o) => o.days), 1);
    const rows = waits.map((o, i) => {
      const pk = i === 0;
      return `<div style="display:grid;grid-template-columns:${portrait ? '1fr' : '34cqi 1fr 11cqi'};gap:2cqi;align-items:center"><div class="card ok fi" style="--t:${300 + i * 150};position:static;transform:none;--w:auto;font-size:2.3cqi;overflow:hidden;text-overflow:ellipsis">${esc(o.title)}</div><div class="gx${pk ? ' pk' : ''}" style="--t:${600 + i * 150};--t2:1600;height:2.4cqi;width:${Math.max(3, o.days / mx * 100)}%;border-radius:1.2cqi;background:${pk ? 'var(--accent)' : 'var(--idle)'}"></div><b class="fi" style="--t:${900 + i * 150};font-size:2.6cqi;text-align:right;color:${pk ? 'var(--accent-dark)' : 'var(--muted)'}">${nf(o.days)} ${L('d', 'j')}</b></div>`;
    }).join('');
    slides.push({
      id: 'oldest',
      summary: `${L('Longest wait between adding a task and ticking it:', 'Plus longue attente entre l’ajout et la coche :')} ${daysOf(waits[0].days)} (${waits[0].title}).`,
      html: `<div class="c l"><div class="ttl">${reveal(L('Finally ticked off!', 'Enfin cochées !'), 100)}</div><div style="display:flex;flex-direction:column;gap:1.8cqi;width:100%;margin-top:3cqi">${rows}</div></div>`,
    });
  }

  /* ---------- The picture to share ---------- */
  if (quarter === null) slides.push({ id: 'share', summary: L(`Your ${v.year} at a glance: a picture you can save and share.`, `Votre année ${v.year} en un regard : une image à enregistrer et à partager.`), html: bentoHtml(v, env) });
  return slides;
}
