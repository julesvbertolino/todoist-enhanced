import { describe, expect, it } from 'vitest';
import { matchSlashCommands, slashQuery, slashRange } from './slashCommands';

it('matches command names and aliases independently of the translated label', () => {
  const commands = ['h1', 'h2', 'quote', 'code', 'checklist', 'bullets', 'numbered'].map((key) => ({ key, detail: '' }));
  const labels: Record<string, string> = { h1: 'Titre', h2: 'Sous-titre', quote: 'Citation', code: 'Code', checklist: 'Liste de tâches', bullets: 'Puces', numbered: 'Numérotée' };
  for (const [query, expected] of Object.entries({ h1: 'h1', h2: 'h2', quote: 'quote', code: 'code', todo: 'checklist', ul: 'bullets', ol: 'numbered', titre: 'h1' })) {
    expect(matchSlashCommands(commands, query, (command) => labels[command.key])[0]?.key).toBe(expected);
  }
  expect(matchSlashCommands(commands, 'heading', (command) => command.key === 'h1' ? 'Heading' : '')[0]?.key).toBe('h1');
});
describe('slash command trigger', () => {
  it('recognizes a command at a line start or after whitespace', () => {
    expect(slashQuery('  /list', 7)).toEqual({ from: 2, query: 'list' });
    expect(slashQuery('hello /list', 11)).toEqual({ from: 6, query: 'list' });
    expect(slashQuery('/', 1)).toEqual({ from: 0, query: '' });
    expect(slashQuery('**eded/**', 7)).toEqual({ from: 6, query: '' });
  });
  it('finds commands inside empty rich formatting and removes only their markers', () => {
    for (const [line, caret] of [['**/**', 3], ['`/`', 2], ['~~/~~', 3]] as const) {
      expect(slashQuery(line, caret)).not.toBeNull();
      expect(slashRange(line, caret - 1, caret)).toEqual({ from: 0, to: line.length });
    }
  });
  it('does not open in words, URLs or after whitespace in a query', () => {
    for (const line of ['a/b', 'https://example.com', '/two words']) expect(slashQuery(line, line.length)).toBeNull();
  });
});
