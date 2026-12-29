import { en, type TranslationKey } from './en';

/**
 * Every language the app speaks, in the order the list shows them. Adding one
 * is an entry here, a dictionary beside `en.ts` and its date words in
 * `domain/languagePackData.ts`.
 *
 * `intl` is what dates and numbers are formatted with, `todoist` the language
 * a repeat rule is sent in.
 */
export const LOCALES = {
  en: { name: 'English', flag: '🇬🇧', intl: 'en-GB', todoist: 'en' },
  fr: { name: 'Français', flag: '🇫🇷', intl: 'fr-FR', todoist: 'fr' },
  it: { name: 'Italiano', flag: '🇮🇹', intl: 'it-IT', todoist: 'it' },
  nl: { name: 'Nederlands', flag: '🇳🇱', intl: 'nl-NL', todoist: 'nl' },
  'pt-BR': { name: 'Português (Brasil)', flag: '🇧🇷', intl: 'pt-BR', todoist: 'pt' },
} as const;

export type Locale = keyof typeof LOCALES;
export type { TranslationKey };

/** The languages as a list a select can show. */
export const LANGUAGE_OPTIONS = (Object.keys(LOCALES) as Locale[])
  .map((value) => ({ value, label: `${LOCALES[value].flag} ${LOCALES[value].name}` }));

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(LOCALES, value);

/** The tag `Intl` formats this language with. */
export const intlTag = (locale: Locale): string => (LOCALES[locale] ?? LOCALES.en).intl;

type Dictionary = Record<TranslationKey, string>;
/** The date words come with the dictionary: a language is ready with both or neither. */
const withDateWords = <T>(dictionary: Promise<T>): Promise<T> =>
  Promise.all([dictionary, import('@/domain/languagePackData')]).then(([module]) => module);
const loaders: Record<Exclude<Locale, 'en'>, () => Promise<Dictionary>> = {
  fr: () => import('./fr').then((module) => module.fr),
  it: () => withDateWords(import('./it')).then((module) => module.it),
  nl: () => withDateWords(import('./nl')).then((module) => module.nl),
  'pt-BR': () => withDateWords(import('./pt-BR')).then((module) => module.ptBR),
};
const dictionaries: Partial<Record<Locale, Dictionary>> = { en };
const loading: Partial<Record<Locale, Promise<void>>> = {};

/** Load a language before making it active; a failed load can be retried. */
export function loadLocale(locale: Locale): Promise<void> {
  if (locale === 'en' || dictionaries[locale] || !isLocale(locale)) return Promise.resolve();
  return loading[locale] ??= loaders[locale]().then((dictionary) => { dictionaries[locale] = dictionary; }).catch((error: unknown) => {
    delete loading[locale];
    throw error;
  });
}

/** Picks the interface language from the browser the first time the app runs. */
export function detectLocale(): Locale {
  if (typeof navigator === 'undefined') return 'en';
  const language = navigator.language.toLowerCase().split('-')[0];
  if (language === 'pt') return 'pt-BR';
  return isLocale(language) ? language : 'en';
}

export type TranslateValues = Record<string, string | number>;

/**
 * Looks up a string and fills in its placeholders.
 *
 * A key ending in a count uses the `_one` / `_other` pair, which is all the
 * plural handling these languages need here.
 */
export function translate(
  locale: Locale,
  key: TranslationKey,
  values?: TranslateValues,
): string {
  const dictionary = dictionaries[locale] ?? en;
  let template: string | undefined = dictionary[key];

  if (values && typeof values.count === 'number') {
    const plural = values.count === 1 ? `${key}_one` : `${key}_other`;
    const pluralised = (dictionary as Record<string, string>)[plural];
    if (pluralised) template = pluralised;
  }

  if (template === undefined) {
    // A missing string must never blank out the interface.
    return (en as Record<string, string>)[key] ?? key;
  }

  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}
