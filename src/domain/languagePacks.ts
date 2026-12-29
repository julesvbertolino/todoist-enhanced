/**
 * The languages added after English and French, as the readers see them.
 *
 * English and French are written into `nlp.ts` and `recurrence.ts`. The words
 * of the others are in `languagePackData.ts`, which is downloaded with the
 * language itself and registers them here.
 */
import type { Locale } from '@/i18n';
import type { RecurrenceReading } from './recurrence';

export type PackLocale = Exclude<Locale, 'en' | 'fr'>;

export interface LanguagePack {
  /** Twelve entries, January first, as regex alternatives. */
  months: string[];
  /** Seven entries, Sunday first: the whole pattern of each day, boundaries included. */
  weekdays: string[];
  /** Phrases that are a number of days from today. Order matters: longest first. */
  days: Array<[RegExp, number]>;
  nextWeek: RegExp;
  /** "in 3 days": (amount)(unit). A unit starting with `weeks` or `months` is told by its own pattern. */
  relative: RegExp;
  weekUnit: RegExp;
  monthUnit: RegExp;
  /** "in 2 hours": (amount)(unit). */
  offset: RegExp;
  hourUnit: RegExp;
  amounts: Record<string, number>;
  weekend: RegExp;
  nextWeekend: RegExp;
  nextMonth: RegExp;
  nextYear: RegExp;
  /** Clock forms of this language: (hours)(minutes?). */
  times: RegExp[];
  /** A part of the day and the hour Todoist gives it. Longest first. */
  dayParts: Array<[RegExp, number]>;
  /** Between a day number and its month: "10 de março". */
  ofMonth: string;
  /** Words offered while a date is being typed. */
  suggestions: string[];
  repeat: {
    /** What opens a rule. A `!` right after it counts from completion. */
    every: string;
    /** "every other". */
    other: string;
    hour: string; day: string; week: string; month: string; quarter: string; year: string;
    workday: string;
    weekend: string;
    /** One-word rules and the English they stand for. */
    shorthand: Array<[string, string]>;
    /** Position in the month and its English. */
    positions: Array<[string, string]>;
    ofTheMonth: string;
    /** "at", before a time. */
    at: string;
    and: string;
    from: string;
    until: string;
  };
}

type RuleReader = (raw: string, pack: LanguagePack, locale: Locale) => RecurrenceReading | null;

const packs: Partial<Record<Locale, LanguagePack>> = {};
let readRule: RuleReader | null = null;

export function registerPacks(data: Record<PackLocale, LanguagePack>, reader: RuleReader) {
  Object.assign(packs, data);
  readRule = reader;
}

/** The pack of a loaded language; null for the two written into the readers. */
export const packOf = (locale: Locale | undefined): LanguagePack | null => (locale && packs[locale]) || null;

export const readPackRule = (raw: string, pack: LanguagePack, locale: Locale) => readRule?.(raw, pack, locale) ?? null;
