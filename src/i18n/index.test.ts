import { describe, expect, it } from 'vitest';
import { en } from './en';
import { LOCALES, detectLocale, loadLocale, translate, type Locale } from './index';
import { fr } from './fr';
import { it as italian } from './it';
import { nl } from './nl';
import { ptBR } from './pt-BR';

/** A singular may spell its number out ("un mois"), so `{count}` is free there. */
const placeholders = (key: string, text: string) => (text.match(/\{\w+\}/g) ?? [])
  .filter((name) => !(key.endsWith('_one') && name === '{count}')).sort().join();

describe('language loading', () => {
  it('loads French before it is used and retains English', async () => {
    await Promise.all([loadLocale('fr'), loadLocale('fr')]);
    expect(translate('fr', 'nav.today')).toBe(fr['nav.today']);
    expect(translate('en', 'nav.today')).not.toBe(fr['nav.today']);
    expect(translate('fr', 'nav.today')).not.toBe('nav.today');
  });

  it('loads every language of the list', async () => {
    for (const locale of Object.keys(LOCALES) as Locale[]) {
      await loadLocale(locale);
      expect(translate(locale, 'nav.today')).not.toBe('nav.today');
      if (locale !== 'en') expect(translate(locale, 'nav.today')).not.toBe(en['nav.today']);
    }
  });

  it.each([['fr', fr], ['it', italian], ['nl', nl], ['pt-BR', ptBR]] as const)(
    '%s keeps every key and placeholder of English', (_, dictionary) => {
      expect(Object.keys(dictionary).sort()).toEqual(Object.keys(en).sort());
      const broken = (Object.keys(en) as (keyof typeof en)[])
        .filter((key) => placeholders(key, dictionary[key]) !== placeholders(key, en[key]));
      expect(broken).toEqual([]);
    });

  it('picks the interface language of the browser', () => {
    const cases = [['it-IT', 'it'], ['nl-BE', 'nl'], ['pt-PT', 'pt-BR'], ['de-DE', 'en']] as const;
    const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
    try {
      for (const [language, expected] of cases) {
        Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { language } });
        expect(detectLocale()).toBe(expected);
      }
    } finally {
      Object.defineProperty(globalThis, 'navigator', original);
    }
  });
});
