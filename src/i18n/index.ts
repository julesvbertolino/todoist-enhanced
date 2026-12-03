import { en, type TranslationKey } from './en';

export type Locale = 'en' | 'fr';
export type { TranslationKey };

const dictionaries: Partial<Record<Locale, Record<TranslationKey, string>>> = { en };
let frenchLoading: Promise<void> | undefined;

/** Load a language before making it active; a failed load can be retried. */
export function loadLocale(locale: Locale): Promise<void> {
  if (locale === 'en' || dictionaries.fr) return Promise.resolve();
  if (!frenchLoading) {
    frenchLoading = import('./fr').then(({ fr }) => { dictionaries.fr = fr; }).catch((error: unknown) => {
      frenchLoading = undefined;
      throw error;
    });
  }
  return frenchLoading;
}

/** Picks the interface language from the browser the first time the app runs. */
export function detectLocale(): Locale {
  if (typeof navigator === 'undefined') return 'en';
  return navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export type TranslateValues = Record<string, string | number>;

/**
 * Looks up a string and fills in its placeholders.
 *
 * A key ending in a count uses the `_one` / `_other` pair, which is all the
 * plural handling English and French need here.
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
