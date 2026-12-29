import { ruleFromString } from './repeatRule';
import { intlTag, translate, type Locale } from '@/i18n';

/** Describe only rules that can be represented without losing scheduling details. */
export function repeatDescription(raw: string, locale: Locale): string {
  const rule = ruleFromString(raw);
  if (!rule || rule.interval < 1 || rule.time || rule.end || rule.monthly !== 'day' || /\b(?:starting|à partir du)\b/i.test(raw)) return raw;
  if (rule.weekdays.length) {
    if (rule.interval !== 1 || rule.fromCompletion) return raw;
    const days = rule.weekdays.map((day) => new Intl.DateTimeFormat(intlTag(locale), { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + day))));
    return translate(locale, 'repeatText.on', { days: days.join(', ') });
  }
  // An explicit calendar anchor (e.g. "every 15th") cannot be reconstructed from RepeatRule alone.
  if (/\b\d+(?:st|nd|rd|th|er|e)\b/i.test(raw) || /\b(?:last|dernier)\b/i.test(raw) || /(?:every|each|chaque)\s+\d{1,2}\s*$/i.test(raw)) return raw;
  const n = rule.interval;
  const unit = translate(locale, `repeatText.${rule.unit}`, { count: n });
  const period = `${n} ${unit}`;
  if (rule.fromCompletion) return translate(locale, 'repeatText.after', { period });
  if (n === 1) return translate(locale, 'repeatText.every', { unit });
  return translate(locale, 'repeatText.everyN', { period });
}
