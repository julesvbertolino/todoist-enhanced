import { describe, expect, it } from 'vitest';
import { slashQuery, slashRange } from './slashCommands';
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
