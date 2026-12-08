import { ruleFromString } from './repeatRule';
import type { Locale } from '@/i18n';

/** Describe only rules that can be represented without losing scheduling details. */
export function repeatDescription(raw: string, locale: Locale): string {
  const rule = ruleFromString(raw);
  if (!rule || rule.interval < 1 || rule.time || rule.end || rule.monthly !== 'day' || /\b(?:starting|à partir du)\b/i.test(raw)) return raw;
  const fr = locale === 'fr';
  if (rule.weekdays.length) {
    if (rule.interval !== 1 || rule.fromCompletion) return raw;
    const days = rule.weekdays.map((day) => new Intl.DateTimeFormat(fr ? 'fr-FR' : 'en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + day))));
    return fr ? `Se répète le ${days.join(', ')}` : `Repeats on ${days.join(', ')}`;
  }
  // An explicit calendar anchor (e.g. "every 15th") cannot be reconstructed from RepeatRule alone.
  if (/\b\d+(?:st|nd|rd|th|er|e)\b/i.test(raw) || /\b(?:last|dernier)\b/i.test(raw) || /(?:every|each|chaque)\s+\d{1,2}\s*$/i.test(raw)) return raw;
  const words = fr ? { day: ['jour', 'jours'], workday: ['jour ouvré', 'jours ouvrés'], week: ['semaine', 'semaines'], month: ['mois', 'mois'], year: ['an', 'ans'] } : { day: ['day', 'days'], workday: ['workday', 'workdays'], week: ['week', 'weeks'], month: ['month', 'months'], year: ['year', 'years'] };
  const n = rule.interval;
  const period = `${n} ${words[rule.unit][n === 1 ? 0 : 1]}`;
  if (rule.fromCompletion) return fr ? `Se répète ${period} après validation` : `Repeats ${period} after completion`;
  if (n === 1) return fr ? `Se répète chaque ${words[rule.unit][0]}` : `Repeats every ${words[rule.unit][0]}`;
  return fr ? `Se répète tous les ${period}` : `Repeats every ${period}`;
}
