import { describe, expect, it } from 'vitest';
import {
  TODOIST_ICON_TO_ID, projectIconFields, projectIconOf, readProjectIcon, withProjectIcon,
} from './projectIcons';
import { PROJECT_ICON_IDS } from './projectIconIds';

describe('project icons shared with Todoist', () => {
  it('maps each of Todoist\'s 49 icons to a distinct, known Enhanced icon', () => {
    const ids = Object.values(TODOIST_ICON_TO_ID);
    expect(ids).toHaveLength(49);
    expect(new Set(ids).size).toBe(49);
    for (const id of ids) expect(PROJECT_ICON_IDS).toContain(id);
  });

  it('shows Todoist\'s icon when it is set, and wins over a marker that disagrees', () => {
    expect(projectIconOf({ icon: 'person_2', description: withProjectIcon('Notes', 'target') })).toBe('users');
    expect(projectIconOf({ icon: 'laptop' })).toBe('laptop');
  });

  it('falls back to the marker when Todoist has no icon, or one Enhanced does not know', () => {
    expect(projectIconOf({ icon: null, description: withProjectIcon('', 'dumbbell') })).toBe('dumbbell');
    expect(projectIconOf({ icon: 'something_new', description: withProjectIcon('', 'bug') })).toBe('bug');
    expect(projectIconOf({ description: 'plain' })).toBeNull();
    expect(projectIconOf(null)).toBeNull();
  });

  it('writes a shared icon to Todoist\'s field and leaves no marker', () => {
    const project = { icon: null, description: withProjectIcon('Notes', 'house') };
    const fields = projectIconFields(project, 'Notes', 'heart');
    expect(fields).toEqual({ description: 'Notes', icon: 'heart' });
    expect(readProjectIcon(fields.description)).toBeNull();
  });

  it('writes an Enhanced-only icon as a marker and clears Todoist\'s field', () => {
    const fields = projectIconFields({ icon: 'house' }, 'Notes', 'dumbbell');
    expect(fields.icon).toBeNull();
    expect(readProjectIcon(fields.description)).toBe('dumbbell');
  });

  it('removes the icon everywhere, and leaves the field alone when it would not change', () => {
    expect(projectIconFields({ icon: 'heart', description: '' }, 'Notes', null)).toEqual({ description: 'Notes', icon: null });
    expect(projectIconFields({ icon: 'heart' }, 'Notes', 'heart')).toEqual({ description: 'Notes' });
    expect(projectIconFields({ icon: null, description: withProjectIcon('', 'dumbbell') }, '', 'dumbbell')).not.toHaveProperty('icon');
  });

  it('sends a new project\'s shared icon with its creation', () => {
    expect(projectIconFields(null, '', 'plane')).toEqual({ description: '', icon: 'airplane' });
  });
});
