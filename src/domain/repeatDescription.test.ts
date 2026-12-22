import { beforeAll, describe, expect, it } from 'vitest';
import { repeatDescription } from './repeatDescription';
import { loadLocale } from '@/i18n';

beforeAll(() => loadLocale('fr'));

describe('repeatDescription', () => {
  it('distinguishes due-date and completion rules in both interface languages', () => {
    expect(repeatDescription('every 3 days', 'en')).toBe('Repeats every 3 days');
    expect(repeatDescription('chaque! 3 jours', 'en')).toBe('Repeats 3 days after completion');
    expect(repeatDescription('every! 3 days', 'fr')).toBe('Se répète 3 jours après validation');
  });
  it('keeps rules it cannot accurately describe', () => {
    expect(repeatDescription('every first workday', 'en')).toBe('every first workday');
    expect(repeatDescription('every 3 days at 8pm', 'fr')).toBe('every 3 days at 8pm');
  });
});
