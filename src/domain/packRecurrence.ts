/**
 * A repeat rule typed in Italian, Dutch or Portuguese.
 *
 * The phrase is recognised in its own language and sent to Todoist as the
 * English rule it stands for, which is the one form it is certain to accept:
 * a rule it cannot parse refuses the whole task (#432). Only the shapes that
 * translate without a doubt are read; anything else stays in the title.
 */
import type { LanguagePack } from './languagePacks';
import { readNaturalDate, foldKeepingLength } from './nlp';
import type { RecurrenceReading } from './recurrence';
import type { Locale } from '@/i18n';

const EN_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const EN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function readPackRecurrence(raw: string, pack: LanguagePack, locale: Locale): RecurrenceReading | null {
  const text = foldKeepingLength(raw);
  const w = pack.repeat;
  const units: Array<[string, string]> = [[w.hour, 'hour'], [w.day, 'day'], [w.week, 'week'], [w.month, 'month'], [w.quarter, 'quarter'], [w.year, 'year']];
  const anyUnit = `(?:${units.map(([words]) => words).join('|')})`;
  const unitOf = (word: string) => units.find(([words]) => new RegExp(`^(?:${words})$`).test(word))![1];
  const weekday = `(?:${pack.weekdays.join('|')})`;
  const dayOf = (word: string) => EN_DAYS[pack.weekdays.findIndex((source) => new RegExp(`^(?:${source})$`).test(word))];
  const separator = `\\s*(?:,|&|\\b${w.and}\\b)\\s*`;
  const list = `${weekday}(?:${separator}${weekday})*`;
  const days = (found: string) => (found.match(new RegExp(weekday, 'g')) ?? []).map(dayOf).join(', ');
  const position = `(?:${w.positions.map(([words]) => words).join('|')})`;
  // Some positions look ahead for the space after them, so they are tested with one.
  const positionOf = (word: string) => w.positions.find(([words]) => new RegExp(`^(?:${words})(?= $)`).test(`${word} `))![1];
  const month = `(?:${pack.months.join('|')})`;
  const monthOf = (word: string) => EN_MONTHS[pack.months.findIndex((source) => new RegExp(`^(?:${source})$`).test(word))];
  const every = `\\b${w.every}(!)?`;

  /* Longest forms first, as in recurrence.ts: a short one is a prefix of them. */
  const cores: Array<[string, (match: RegExpMatchArray) => string]> = [
    [`${every}\\s+(${position})\\s+(${weekday})${w.ofTheMonth}`, (m) => `${positionOf(m[2])} ${dayOf(m[3])}`],
    [`${every}\\s+(\\d{1,2})\\s+${pack.ofMonth}(${month})\\b`, (m) => `${m[2]} ${monthOf(m[3])}`],
    [`${every}\\s+(\\d{1,3})\\s+${w.week}\\s+(${list})`, (m) => `${m[2]} weeks ${days(m[3])}`],
    [`${every}\\s+(\\d{1,3})\\s+(${anyUnit})\\b`, (m) => `${m[2]} ${unitOf(m[3])}s`],
    [`${every}\\s+${w.other}\\s+(${anyUnit}|${weekday})\\b`, (m) => `other ${new RegExp(`^${anyUnit}$`).test(m[2]) ? unitOf(m[2]) : dayOf(m[2])}`],
    [`${every}\\s+(?:${w.workday})\\b`, () => 'weekday'],
    [`${every}\\s+(?:${w.weekend})\\b`, () => 'weekend'],
    [`${every}\\s+(${list})`, (m) => days(m[2])],
    [`${every}\\s+(${anyUnit})\\b`, (m) => unitOf(m[2])],
  ];

  const tail = `(?:\\s+${w.at}\\s+(\\d{1,2})(?:[:h.](\\d{2}))?(?:\\s*(?:uur|horas|h)\\b)?)?`;
  let found: { index: number; length: number; rule: string; completion: boolean } | null = null;
  for (const [core, english] of cores) {
    const match = text.match(new RegExp(core));
    if (!match) continue;
    // "om de dag" is every other day, not every day.
    const other = match[0].startsWith('om de') && !/\d|andere/.test(match[0]) ? 'other ' : '';
    const completion = match[1] === '!';
    found = { index: match.index!, length: match[0].length, completion, rule: `every${completion ? '!' : ''} ${other}${english(match)}` };
    break;
  }
  if (!found) {
    for (const [words, english] of w.shorthand) {
      const match = text.match(new RegExp(`\\b(?:${words})\\b`));
      if (match) { found = { index: match.index!, length: match[0].length, completion: false, rule: english }; break; }
    }
  }
  if (!found) return null;

  let end = found.index + found.length;
  let rule = found.rule;
  const time = text.slice(end).match(new RegExp(`^${tail}`));
  if (time?.[1] && Number(time[1]) < 24 && Number(time[2] ?? 0) < 60) {
    rule += ` at ${Number(time[1])}:${time[2] ?? '00'}`;
    end += time[0].length;
  }
  /* A start and an end, when what follows the word reads as a date. */
  for (const [words, english] of [[w.from, 'starting'], [w.until, 'ending']] as const) {
    const opener = text.slice(end).match(new RegExp(`^\\s+${words}\\s+`));
    if (!opener) continue;
    const start = end + opener[0].length;
    const iso = text.slice(start).match(/^\d{4}-\d{2}-\d{2}/);
    const reading = iso ? null : readNaturalDate(raw.slice(start), new Date(), { locale, bareTime: false });
    if (iso) { rule += ` ${english} ${iso[0]}`; end = start + iso[0].length; }
    else if (reading && reading.index === 0) { rule += ` ${english} ${reading.date.slice(0, 10)}`; end = start + reading.matched.length; }
  }

  return {
    matched: raw.slice(found.index, end),
    index: found.index,
    string: rule,
    lang: 'en',
    fromCompletion: found.completion,
  };
}
