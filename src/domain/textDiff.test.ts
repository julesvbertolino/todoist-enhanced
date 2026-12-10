import { describe, expect, it } from 'vitest';
import { textDiff, withContext } from './textDiff';

describe('textDiff', () => {
  it('marks only the words that changed', () => {
    expect(textDiff('Book the room today', 'Book the big room today')).toEqual({ pre: 'Book the ', del: '', ins: 'big ', post: 'room today' });
    expect(textDiff('call Ana', 'call Bob')).toEqual({ pre: 'call ', del: 'Ana', ins: 'Bob', post: '' });
  });
  it('reads a text with nothing before or after as one edit', () => {
    expect(textDiff('', 'new')).toEqual({ pre: '', del: '', ins: 'new', post: '' });
    expect(textDiff('old', '')).toEqual({ pre: '', del: 'old', ins: '', post: '' });
  });
  it('shortens the shared words around a long text, at word boundaries', () => {
    const long = `${'word '.repeat(40)}RED${' word'.repeat(40)}`;
    const cut = withContext(textDiff(long, long.replace('RED', 'BLUE')));
    expect(cut.del).toBe('RED');
    expect(cut.ins).toBe('BLUE');
    expect(cut.pre.startsWith('…')).toBe(true);
    expect(cut.post.endsWith('…')).toBe(true);
    expect(cut.pre.length).toBeLessThanOrEqual(40);
    expect(cut.post.length).toBeLessThanOrEqual(40);
  });
  it('leaves a short text whole', () => {
    expect(withContext(textDiff('a b c', 'a x c'))).toEqual({ pre: 'a ', del: 'b', ins: 'x', post: ' c' });
  });
});
