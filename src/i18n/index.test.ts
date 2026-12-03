import { describe, expect, it } from 'vitest';
import { loadLocale, translate } from './index';
import { fr } from './fr';

describe('language loading', () => {
  it('loads French before it is used and retains English', async () => {
    await Promise.all([loadLocale('fr'), loadLocale('fr')]);
    expect(translate('fr', 'nav.today')).toBe(fr['nav.today']);
    expect(translate('en', 'nav.today')).not.toBe(fr['nav.today']);
    expect(translate('fr', 'nav.today')).not.toBe('nav.today');
  });
});
