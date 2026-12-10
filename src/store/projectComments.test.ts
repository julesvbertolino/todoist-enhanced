import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/db/idb', () => ({
  saveSnapshot: vi.fn(async () => {}), reserveSnapshot: vi.fn(async () => ({ epoch: 'test', revision: 1 })),
  savePrefs: vi.fn(async () => {}), loadPrefs: vi.fn(async () => null), readQueue: vi.fn(async () => []),
}));
const api = vi.hoisted(() => ({
  createProjectComment: vi.fn(), rewriteComment: vi.fn(), eraseComment: vi.fn(),
}));
vi.mock('@/api/tasks', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/tasks')>()), ...api }));

import { emptySnapshot, type Note, type Project } from '@/domain/types';
import { useStore } from './store';

const note = (over: Partial<Note>): Note => ({
  id: '9001', item_id: null, project_id: 'p1', content: 'Hello', posted_at: '2026-12-10T10:00:00Z',
  posted_uid: 'me', is_deleted: false, file_attachment: null, ...over,
});
const seed = (notes: Note[] = []) => useStore.setState({
  demo: false,
  snapshot: {
    ...emptySnapshot(),
    projects: { p1: { id: 'p1', name: 'Site' } as Project },
    notes: Object.fromEntries(notes.map((n) => [n.id, n])),
  },
});

describe('project comments (#666)', () => {
  beforeEach(() => { vi.clearAllMocks(); seed(); });

  it('posts through the comments endpoint once, and swaps the temporary comment for the real one', async () => {
    api.createProjectComment.mockResolvedValue(note({ id: '9002', content: 'Hi' }));
    expect(await useStore.getState().addProjectComment('p1', ' Hi ', null, ['u2'])).toBe(true);
    expect(api.createProjectComment).toHaveBeenCalledTimes(1);
    expect(api.createProjectComment).toHaveBeenCalledWith('p1', 'Hi', null, ['u2']);
    const ids = Object.keys(useStore.getState().snapshot.notes);
    expect(ids).toEqual(['9002']);
  });

  it('takes a refused comment back off the screen and says so', async () => {
    api.createProjectComment.mockRejectedValue(new Error('refused'));
    expect(await useStore.getState().addProjectComment('p1', 'Hi')).toBe(false);
    expect(Object.keys(useStore.getState().snapshot.notes)).toHaveLength(0);
  });

  it('ignores an empty comment', async () => {
    expect(await useStore.getState().addProjectComment('p1', '   ')).toBe(false);
    expect(api.createProjectComment).not.toHaveBeenCalled();
  });

  it('edits and deletes a project comment with one request each, and rolls back a refusal', async () => {
    seed([note({})]);
    api.rewriteComment.mockResolvedValue(undefined);
    await useStore.getState().updateComment('9001', 'Edited');
    expect(api.rewriteComment).toHaveBeenCalledWith('9001', 'Edited');
    expect(useStore.getState().snapshot.notes['9001'].content).toBe('Edited');

    api.eraseComment.mockRejectedValue(new Error('refused'));
    await useStore.getState().deleteComment('9001');
    expect(api.eraseComment).toHaveBeenCalledTimes(1);
    expect(useStore.getState().snapshot.notes['9001'].is_deleted).toBe(false);
  });
});
