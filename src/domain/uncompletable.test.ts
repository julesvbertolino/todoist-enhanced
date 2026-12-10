import { describe, expect, it } from 'vitest';
import { storedTaskContent } from './types';

describe('renaming an uncompletable task (#613)', () => {
  it('keeps the Todoist marker the title on screen does not show', () => {
    expect(storedTaskContent({ content: '* Standing' }, 'Renamed')).toBe('* Renamed');
    expect(storedTaskContent({ content: '* Standing' }, '* Renamed')).toBe('* Renamed');
    expect(storedTaskContent({ content: 'Plain' }, 'Renamed')).toBe('Renamed');
  });
});
