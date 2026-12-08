import { avatar, esc, logo, shares, streakTitle } from './markup';
import type { RecapView, StoryEnv } from './story';

/**
 * The picture to share: eight white cards on the accent with the year at the
 * centre (mockup 13A). The cards are described once, here, and drawn twice:
 * as markup in the story and on a canvas for the saved image, so that both
 * say the same thing.
 */

export type Visual =
  | { kind: 'bars'; values: number[]; peak: number; axis: string[]; spread?: boolean }
  | { kind: 'thermo'; pct: number }
  | { kind: 'stack'; shares: number[]; colors: string[] }
  | { kind: 'streak'; count: number }
  | { kind: 'calendar'; month: string; day: number; weekday: string }
  | { kind: 'priorities'; shares: number[]; suffix: string }
  | { kind: 'note'; lines: [string, string] }
  | { kind: 'none' };

export interface BentoCard {
  area: 'r' | 't' | 's' | 'd' | 'h' | 'x' | 'p' | 'o';
  title: string;
  value: string;
  sub: string;
  /** The value is drawn in the accent. */
  accentValue?: boolean;
  /** Or in this colour. */
  valueColor?: string;
  /** The person's picture and name head the card. */
  person?: boolean;
  pill?: string;
  visual: Visual;
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const parseDay = (date: string) => new Date(`${date}T12:00:00`);

export function bentoModel(v: RecapView, env: Pick<StoryEnv, 'fr'>): BentoCard[] {
  const fr = env.fr;
  const L = (en: string, french: string) => fr ? french : en;
  const intl = fr ? 'fr-FR' : 'en-GB';
  const nf = (n: number, d = 0) => new Intl.NumberFormat(intl, { maximumFractionDigits: d, minimumFractionDigits: d }).format(d ? n : Math.round(n));
  const argmax = (a: number[]) => a.indexOf(Math.max(...a));
  const weekday = (index: number, style: 'long' | 'short') => new Intl.DateTimeFormat(intl, { weekday: style }).format(new Date(2024, 0, 1 + index)).replace('.', '');
  const hourText = (h: number) => fr ? `${h} h` : `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
  const pl = (n: number, one: string, many: string) => (fr ? n < 2 : n === 1) ? one : many;
  const pctText = (n: number) => fr ? `${n}\u00a0%` : `${n}%`;
  const dateY = (iso: string) => new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'long', ...(iso.slice(0, 4) !== String(v.year) ? { year: 'numeric' } : {}) }).format(parseDay(iso));
  const monthLetters = 'JFMAMJJASOND'.split('');
  const perDay = v.total / Math.max(1, v.elapsedDays);
  const weekdayPk = argmax(v.weekdayAverages);
  const hourPk = argmax(v.byHour);
  const early = v.byHour.slice(0, 6).reduce((a, b) => a + b, 0) / Math.max(1, v.total) > .02;
  const lo = early ? 0 : 6;
  const spare: BentoCard['visual'][] = [];
  const monthPk = argmax(v.months);
  // What stands in for a card whose figures this account does not have.
  const fallbacks = [
    (area: BentoCard['area']): BentoCard => ({ area, title: L('Active days', 'Jours actifs'), value: nf(v.activeDays), sub: L('with at least one task', 'avec au moins une tâche'), visual: { kind: 'bars', values: v.months, peak: monthPk, axis: monthLetters, spread: true } }),
    (area: BentoCard['area']): BentoCard => ({ area, title: L('Most active month', 'Mois le plus actif'), value: cap(new Intl.DateTimeFormat(intl, { month: 'long' }).format(new Date(v.year, monthPk, 1))), sub: `${nf(v.months[monthPk])} ${pl(v.months[monthPk], L('task', 'tâche'), L('tasks', 'tâches'))}`, visual: { kind: 'bars', values: v.months, peak: monthPk, axis: monthLetters, spread: true } }),
    (area: BentoCard['area']): BentoCard => ({ area, title: L('Tasks a day', 'Tâches par jour'), value: nf(perDay, perDay < 10 ? 1 : 0), sub: L('on average', 'en moyenne'), visual: { kind: 'bars', values: v.weekdayAverages, peak: weekdayPk, axis: (fr ? 'LMMJVSD' : 'MTWTFSS').split(''), spread: true } }),
    (area: BentoCard['area']): BentoCard => ({ area, title: L('Busiest month', 'Mois le plus chargé'), value: cap(new Intl.DateTimeFormat(intl, { month: 'long' }).format(new Date(v.year, monthPk, 1))), sub: `${nf(v.months[monthPk])} ${pl(v.months[monthPk], L('task', 'tâche'), L('tasks', 'tâches'))}`, visual: { kind: 'bars', values: v.months, peak: monthPk, axis: monthLetters, spread: true } }),
  ];
  void spare;
  let standIn = 0;
  const stand = (area: BentoCard['area']) => (fallbacks[standIn++ % fallbacks.length] ?? ((a: BentoCard['area']) => ({ area: a, title: '', value: '', sub: '', visual: { kind: 'note', lines: ['', ''] } } as BentoCard)))(area);
  const k = v.karma;
  const share = v.priorities ? shares(v.priorities) : null;
  const c = v.comparison;
  const rawChange = c ? (c.now - c.before) / c.before : null;
  // Over the same dates of both years: said so whenever it is not two whole years.
  const versus = `vs ${c && (c.since || v.partial) ? L(`same period ${v.year - 1}`, `même période ${v.year - 1}`) : v.year - 1}`;
  // The same threshold as the comparison slide: under 3 %, it reads "about the same".
  const change = rawChange === null ? null : Math.abs(rawChange) < .03 ? 0 : Math.round(rawChange * 100);
  const s = v.streak;
  const best = v.bestDay;
  const bestDate = best ? parseDay(best.date) : null;
  return [
    k ? {
      area: 'r', title: v.user.first, value: k.name, accentValue: true, person: true,
      sub: `${nf(k.points)} ${L('karma points', 'points de karma')}`,
      visual: { kind: 'thermo', pct: k.progress },
    } : stand('r'),
    {
      area: 't', title: L('Tasks completed', 'Tâches terminées'), value: nf(v.total),
      sub: `${v.partial ? L('so far in', 'depuis janvier') : L('in', 'en')} ${v.year}`,
      pill: change === null ? undefined : change === 0 ? `${fr ? 'Stable' : 'Flat'} ${versus}` : `${change > 0 ? '+' : '−'}${Math.abs(change)}${fr ? '\u00a0%' : '%'} ${versus}`,
      visual: { kind: 'bars', values: v.months, peak: monthPk, axis: monthLetters, spread: true },
    },
    {
      area: 's', title: L('Average a day', 'Moyenne par jour'), value: nf(perDay, perDay < 10 ? 1 : 0), // The average is over every day of the period, the active ones among them.
      sub: fr ? `sur ${nf(v.elapsedDays)} ${pl(v.elapsedDays, 'jour', 'jours')}, dont ${nf(v.activeDays)} ${pl(v.activeDays, 'actif', 'actifs')}` : `over ${nf(v.elapsedDays)} ${pl(v.elapsedDays, 'day', 'days')}, ${nf(v.activeDays)} active`,
      visual: { kind: 'none' },
    },
    s ? {
      area: 'o', title: streakTitle(s, L, false),
      value: `${nf(s.count)} ${pl(s.count, L('day', 'jour'), L('days', 'jours'))}`, sub: `${dateY(s.start)} → ${dateY(s.end)}`, visual: { kind: 'streak', count: s.count },
    } : stand('o'),
    {
      area: 'd', title: L('Most productive day', 'Jour le plus productif'), value: cap(weekday(weekdayPk, 'long')),
      sub: `${nf(v.weekdayAverages[weekdayPk], v.weekdayAverages[weekdayPk] < 10 ? 1 : 0)} ${L('tasks on average', 'tâches en moyenne')}`,
      visual: { kind: 'bars', values: v.weekdayAverages, peak: weekdayPk, axis: (fr ? 'LMMJVSD' : 'MTWTFSS').split(''), spread: true },
    },
    {
      area: 'h', title: L('Peak hour', 'Heure de pointe'), value: hourText(hourPk),
      sub: hourPk < 12 ? L('you are a morning person', 'plutôt actif le matin') : hourPk < 18 ? L('you are an afternoon person', 'plutôt actif l’après-midi') : L('you are an evening person', 'plutôt actif le soir'),
      visual: { kind: 'bars', values: v.byHour.slice(lo), peak: Math.max(0, hourPk - lo), axis: lo === 0 ? (fr ? ['0\u00a0h', '6\u00a0h', '12\u00a0h', '18\u00a0h', '24\u00a0h'] : ['12am', '6am', '12pm', '6pm', '12am']) : [fr ? '6 h' : '6am', fr ? '12 h' : '12pm', fr ? '18 h' : '6pm', fr ? '24 h' : '12am'] },
    },
    best && bestDate ? {
      area: 'x', title: L('Record day', 'Journée record'), value: `${nf(best.count)} ${pl(best.count, L('task', 'tâche'), L('tasks', 'tâches'))}`, sub: L('your best day', 'votre record'),
      visual: { kind: 'calendar', month: new Intl.DateTimeFormat(intl, { month: 'short' }).format(bestDate).replace('.', '').toUpperCase(), day: bestDate.getDate(), weekday: new Intl.DateTimeFormat(intl, { weekday: 'long' }).format(bestDate) },
    } : stand('x'),
    share && v.focus !== null ? {
      area: 'p', title: L('Important tasks', 'Tâches importantes'), value: pctText(v.focus), sub: L('of your tasks in priority 1 or 2', 'de vos tâches en priorité 1 ou 2'),
      visual: { kind: 'priorities', shares: share, suffix: fr ? '\u00a0%' : '%' },
    } : stand('p'),
  ];
}

/** The title in the middle of the picture. */
export function bentoTitle(v: RecapView, fr: boolean): { title: string; make: string } {
  return {
    title: fr ? `${v.year} dans Todoist` : `${v.year} in Todoist`,
    make: fr ? 'Faites le vôtre sur' : 'Make yours at',
  };
}

const K = .9;
const INK = { lab: '#5f5f5f', sub: '#6a6a6a', lo: '#ececee' };

function visualHtml(visual: Visual): string {
  switch (visual.kind) {
    case 'bars': {
      const mx = Math.max(...visual.values, 1);
      const bars = `<div style="display:flex;align-items:flex-end;gap:.22cqi;height:${3.4 * K}cqi">${visual.values.map((n, i) => `<i style="flex:1;height:${Math.max(5, n / mx * 100)}%;border-radius:.3cqi;background:${i === visual.peak ? 'var(--accent)' : INK.lo}"></i>`).join('')}</div>`;
      return bars + `<div style="display:flex;justify-content:space-between;font-size:${1.05 * K}cqi;color:${INK.sub};margin-top:${.35 * K}cqi">${visual.axis.map((x) => `<span style="${visual.spread ? 'flex:1;text-align:center' : ''}">${esc(x)}</span>`).join('')}</div>`;
    }
    case 'thermo':
      return `<div style="height:${1.3 * K}cqi;border-radius:${K}cqi;background:${INK.lo};overflow:hidden"><i style="display:block;height:100%;width:${Math.max(6, visual.pct)}%;background:var(--accent)"></i></div>`;
    case 'stack':
      return `<div style="display:flex;gap:.3cqi;height:${1.5 * K}cqi">${visual.shares.map((n, i) => `<i style="flex:${Math.max(n, .01)};border-radius:.5cqi;background:${visual.colors[i] ?? INK.lo}"></i>`).join('')}</div>`;
    case 'streak': {
      // Seven rows like a contribution grid, one column per week, spread across the card.
      const shown = Math.min(visual.count, 84);
      const cols = Math.ceil(shown / 7);
      return `<div style="display:grid;grid-template-rows:repeat(7,${1.04 * K}cqi);grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:${.25 * K}cqi;width:min(100%,${cols * 2.6 * K}cqi)">${`<i style="border-radius:${.3 * K}cqi;background:var(--accent)"></i>`.repeat(shown)}</div>`;
    }
    case 'calendar':
      return `<div style="width:${7.4 * K}cqi;border-radius:${.8 * K}cqi;overflow:hidden;box-shadow:0 0 0 .12cqi #e4e4e8,0 ${.4 * K}cqi ${K}cqi rgba(0,0,0,.1);text-align:center;background:#fff;transform:rotate(-2deg)"><div style="background:var(--accent);color:var(--on-accent);font-size:${.95 * K}cqi;font-weight:800;letter-spacing:.08em;padding:${.35 * K}cqi 0">${esc(visual.month)}</div><b style="display:block;font-size:${3.8 * K}cqi;letter-spacing:-.05em;line-height:1.1;color:#202020">${visual.day}</b><div style="font-size:${.95 * K}cqi;color:#8a8a8a;padding-bottom:${.45 * K}cqi">${esc(visual.weekday)}</div></div>`;
    case 'priorities': {
      const colors = ['var(--f1)', 'var(--f2)', 'var(--f3)', INK.lo];
      return `<div style="display:flex;gap:.3cqi;height:${1.5 * K}cqi">${visual.shares.map((s, i) => `<i style="flex:${Math.max(s, .01)};border-radius:.5cqi;background:${colors[i]}"></i>`).join('')}</div><div style="display:grid;grid-template-columns:repeat(4,1fr);font-size:${1.05 * K}cqi;margin-top:${.4 * K}cqi">${visual.shares.map((s, i) => `<span style="color:${['var(--f1)', 'var(--f2)', 'var(--f3)', INK.sub][i]};font-weight:700;white-space:nowrap">P${i + 1} · ${s}${visual.suffix}</span>`).join('')}</div>`;
    }
    case 'none':
      return '';
    case 'note':
      return `<div style="display:inline-block;background:#fff3a6;color:#3a3200;padding:${.7 * K}cqi ${K}cqi;border-radius:${.3 * K}cqi;transform:rotate(-2deg);box-shadow:0 ${.4 * K}cqi ${.9 * K}cqi rgba(0,0,0,.14);font-size:${1.15 * K}cqi;line-height:1.35">${esc(visual.lines[0])}<br><b>${esc(visual.lines[1])}</b></div>`;
  }
}

export function bentoHtml(v: RecapView, env: StoryEnv): string {
  const fr = env.fr;
  const cards = bentoModel(v, env);
  const label = (title: string, value: string, sub: string, size: number, color = '', titleSize = 1.45) => `<div style="display:flex;flex-direction:column;gap:${.25 * K}cqi;min-width:0">${title ? `<span style="font-size:${titleSize * K}cqi;color:${INK.lab};font-weight:700;white-space:nowrap">${esc(title)}</span>` : ''}<b style="font-size:${size * K}cqi;letter-spacing:-.04em;line-height:1.02;white-space:nowrap;${color ? `color:${color}` : ''}">${esc(value)}</b>${sub ? `<span style="font-size:${1.45 * K}cqi;color:${INK.sub};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</span>` : ''}</div>`;
  const html = cards.map((c, i) => {
    if (c.visual.kind === 'thermo') {
      const person = `<div style="display:flex;align-items:center;gap:${1.1 * K}cqi">${avatar(v.user.avatar, v.user.first.charAt(0).toUpperCase(), `${3.6 * K}cqi`)}<span style="font-size:${1.7 * K}cqi;color:${INK.lab};font-weight:700">${esc(c.title)}</span></div>`;
      return `<div class="sp" style="grid-area:${c.area};--t:${200 + i * 60};background:#fff;color:#202020;border-radius:${1.8 * K}cqi;padding:${1.5 * K}cqi ${1.7 * K}cqi;display:flex;flex-direction:column;justify-content:space-between;gap:${.8 * K}cqi;min-width:0;min-height:0;overflow:hidden">${person}${label('', c.value, c.sub, 2.9, 'var(--accent)')}${visualHtml(c.visual)}</div>`;
    }
    const head = label(c.title, c.value, c.sub, c.area === 't' ? 3.8 : c.area === 's' ? 5.4 : 3.2, c.valueColor ?? '', c.area === 't' ? 2.1 : 1.45);
    const top = c.pill ? `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:${K}cqi">${head}<span style="display:inline-flex;font-size:${1.4 * K}cqi;font-weight:700;padding:${.25 * K}cqi ${.9 * K}cqi;border-radius:${K}cqi;background:var(--accent);color:var(--on-accent);white-space:nowrap">${esc(c.pill)}</span></div>` : head;
    const side = c.visual.kind === 'calendar';
    return `<div class="sp" style="grid-area:${c.area};--t:${200 + i * 60};background:#fff;color:#202020;border-radius:${1.8 * K}cqi;padding:${1.5 * K}cqi ${1.7 * K}cqi;display:flex;flex-direction:${side ? 'row' : 'column'};${side ? 'align-items:flex-start;' : ''}justify-content:space-between;gap:${.8 * K}cqi;min-width:0;min-height:0;overflow:hidden">${top}<div${c.visual.kind === 'priorities' ? ' style="flex:1;display:flex;flex-direction:column;justify-content:center"' : side ? ` style="align-self:flex-end;margin-bottom:${.6 * K}cqi"` : ''}>${visualHtml(c.visual)}</div></div>`;
  }).join('');
  const t = bentoTitle(v, fr);
  const centre = `<div class="fi" style="--t:120;grid-area:c;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:${1.6 * K}cqi;min-height:0"><b style="display:block;font-size:${5.6 * K}cqi;letter-spacing:-.05em;line-height:.95;color:var(--on-accent)">${esc(t.title)}</b><div style="display:flex;align-items:center;justify-content:center;gap:${.7 * K}cqi;font-size:${1.4 * K}cqi;font-weight:600;color:color-mix(in srgb,var(--on-accent) 88%,transparent)">${esc(t.make)} ${logo(`${2.2 * K}cqi`, 'var(--on-accent)', 'var(--accent)')}<b style="color:var(--on-accent)">${esc(v.site)}</b></div></div>`;
  // Total and record on top, the title in the middle, the important tasks closing the bottom row (the order chosen in the mockup).
  const areas = ['t t s r', 'd c c o', 'h x p p'];
  const bg = '<div style="position:absolute;inset:0;background:radial-gradient(50% 60% at 12% 0%,rgba(255,255,255,.26),transparent 70%),radial-gradient(45% 55% at 100% 100%,rgba(0,0,0,.2),transparent 70%),linear-gradient(160deg,color-mix(in srgb,var(--accent) 86%,#fff),var(--accent) 50%,color-mix(in srgb,var(--accent) 82%,#000))"></div>';
  const frame = `${bg}<div style="position:absolute;inset:${2.2 * K}cqi;display:grid;gap:${1.1 * K}cqi;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(3,minmax(0,1fr));grid-template-areas:'${areas.join("' '")}'">${html}${centre}</div>`;
  return `<div class="sp" style="--t:0;position:absolute;left:50%;translate:-50% ${env.portrait ? '-50%' : '0'};width:${env.portrait ? '96%' : '78%'};top:${env.portrait ? '50%' : '2.6cqi'};aspect-ratio:16/10;border-radius:2cqi;overflow:hidden;container-type:inline-size;box-shadow:0 2cqi 5cqi rgba(0,0,0,.2)">${frame}</div>`;
}
