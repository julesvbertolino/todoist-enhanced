import { describe, expect, it } from 'vitest';
import { readNaturalDate } from './nlp';
import { readRecurrence } from './recurrence';
import './languagePackData';
import { parseShorthand } from './shorthand';
import type { Locale } from '@/i18n';

// Tuesday 22 December 2026, 10:00.
const NOW = new Date(2026, 11, 22, 10, 0);
const read = (text: string, locale: Locale) => {
  const found = readNaturalDate(text, NOW, { locale });
  return found ? [found.date, found.matched] : null;
};

describe.each<[Locale, Array<[string, string, string]>, string[]]>([
  ['it', [
    ['Chiamare Marco domani alle 10', '2026-12-23T10:00:00', 'domani alle 10'],
    ['oggi', '2026-12-22', 'oggi'],
    ['dopodomani', '2026-12-24', 'dopodomani'],
    ['lunedì', '2026-12-28', 'lunedì'],
    ['la prossima settimana', '2026-12-28', 'la prossima settimana'],
    ['tra 3 giorni', '2026-12-25', 'tra 3 giorni'],
    ['tra 2 ore', '2026-12-22T12:00:00', 'tra 2 ore'],
    ['il mese prossimo', '2027-01-22', 'il mese prossimo'],
    ['10 marzo', '2027-03-10', '10 marzo'],
    ['domani sera', '2026-12-23T19:00:00', 'domani sera'],
  ], ['scrivere alle colleghe', 'sei in ritardo', 'call tomorrow']],
  ['nl', [
    ['vandaag', '2026-12-22', 'vandaag'],
    ['morgen om 10:30', '2026-12-23T10:30:00', 'morgen om 10:30'],
    ['overmorgen', '2026-12-24', 'overmorgen'],
    ['maandag', '2026-12-28', 'maandag'],
    ['maandagmorgen', '2026-12-28T09:00:00', 'maandagmorgen'],
    ['volgende week', '2026-12-28', 'volgende week'],
    ['over 3 dagen', '2026-12-25', 'over 3 dagen'],
    ['morgenavond', '2026-12-23T19:00:00', 'morgenavond'],
    ['10 maart', '2027-03-10', '10 maart'],
  ], ['praten over 3 projecten', 'half elf', 'do the dishes']],
  ['pt-BR', [
    ['hoje', '2026-12-22', 'hoje'],
    ['amanhã às 10h', '2026-12-23T10:00:00', 'amanhã às 10h'],
    ['amanha as 10h', '2026-12-23T10:00:00', 'amanha as 10h'],
    ['em 3 dias', '2026-12-25', 'em 3 dias'],
    ['depois de amanhã', '2026-12-24', 'depois de amanhã'],
    ['segunda-feira', '2026-12-28', 'segunda-feira'],
    ['ligar na sexta', '2026-12-25', 'na sexta'],
    ['próxima semana', '2026-12-28', 'próxima semana'],
    ['10 de março', '2027-03-10', '10 de março'],
  ], ['segunda reunião com a equipe', 'ler as 3 propostas', 'em casa']],
])('dates typed in %s', (locale, phrases, leftAlone) => {
  it.each(phrases)('reads %s', (text, date, matched) => {
    expect(read(text, locale)).toEqual([date, matched]);
  });
  it.each(leftAlone)('leaves "%s" alone', (text) => {
    expect(read(text, locale)).toBeNull();
    expect(readRecurrence(text, locale)).toBeNull();
  });
});

describe('repeat rules typed in the new languages', () => {
  it.each<[Locale, string, string]>([
    ['it', 'ogni giorno', 'every day'],
    ['it', 'ogni giorno alle 8', 'every day at 8:00'],
    ['it', 'ogni lunedì', 'every mon'],
    ['it', 'ogni 2 settimane', 'every 2 weeks'],
    ['it', 'ogni lunedì e giovedì', 'every mon, thu'],
    ['it', 'ogni primo lunedì del mese', 'every 1st mon'],
    ['nl', 'elke dag', 'every day'],
    ['nl', 'om de dag', 'every other day'],
    ['nl', 'om de 2 weken', 'every 2 weeks'],
    ['nl', 'elke maandag om 9 uur', 'every mon at 9:00'],
    ['nl', 'elke werkdag', 'every weekday'],
    ['pt-BR', 'todo dia', 'every day'],
    ['pt-BR', 'todos os dias às 8h', 'every day at 8:00'],
    ['pt-BR', 'toda segunda', 'every mon'],
    ['pt-BR', 'a cada 2 dias', 'every 2 days'],
    ['pt-BR', 'dias uteis', ''],
    ['pt-BR', 'todo mês', 'every month'],
  ])('%s: "%s"', (locale, text, rule) => {
    const found = readRecurrence(text, locale);
    expect(found?.string ?? '').toBe(rule);
    if (found) expect([found.lang, found.matched]).toEqual(['en', text]);
  });
});

describe('a time said beside a repeat', () => {
  const snapshot = { projects: {}, sections: {}, labels: {}, items: {} } as never;
  it.each([
    ['it', 'a domani alle 10 ogni lunedì'],
    ['nl', 'a morgen om 10 uur elke maandag'],
    ['pt-BR', 'a amanhã às 10 toda segunda'],
  ] as const)('travels inside the rule (%s)', (locale, text) => {
    const read = parseShorthand(text, snapshot, true, [], 'dmy', undefined, undefined, locale);
    expect(read.recurrence?.string).toBe('every mon at 10:00');
    expect(read.content).toBe('a');
  });
});
