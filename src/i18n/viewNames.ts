import type { Locale } from './index';

// Used before the account's dictionary has loaded.
export const defaultViewNames: Record<Locale, string> = {
  en: 'Main view', fr: 'Vue principale', it: 'Vista principale',
  nl: 'Hoofdweergave', 'pt-BR': 'Visualização principal',
};
