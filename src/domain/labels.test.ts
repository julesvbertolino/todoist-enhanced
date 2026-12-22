import { expect, test } from 'vitest';
import { withTagToggled } from './labels';

test('toggling a tag leaves every other label where it was (#704)', () => {
  const labels = ['est-15', 'week', 'shared-by-someone'];
  expect(withTagToggled(labels, 'errand')).toEqual([...labels, 'errand']);
  expect(withTagToggled([...labels, 'errand'], 'errand')).toEqual(labels);
  expect(labels).toHaveLength(3);
});
