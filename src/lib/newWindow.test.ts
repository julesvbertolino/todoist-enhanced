import { describe, expect, it, vi } from 'vitest';
import { appUrl, hashForProject, hashForTask, openInNewWindow } from './newWindow';

describe('new window addresses (#667)', () => {
  it('addresses a task, a project and a view', () => {
    expect(hashForTask('a b')).toBe('#/week?task=a%20b');
    expect(hashForProject('p1')).toBe('#/project/p1');
    expect(hashForProject('p1', 'v2')).toBe('#/project/p1?view=v2');
  });
  it('builds the address on the app itself', () => {
    expect(appUrl('#/x', { origin: 'https://e.test', pathname: '/' } as Location)).toBe('https://e.test/#/x');
  });
  it('falls back to a tab, then reports a block', () => {
    const open = vi.fn().mockReturnValueOnce(null).mockReturnValueOnce({});
    vi.stubGlobal('window', { open, location: { origin: 'https://e.test', pathname: '/' } });
    expect(openInNewWindow('#/x')).toBe(true);
    expect(open).toHaveBeenCalledTimes(2);
    open.mockReset().mockReturnValue(null);
    expect(openInNewWindow('#/x')).toBe(false);
    vi.unstubAllGlobals();
  });
});
