/**
 * A task's labels with one tag put on or taken off. Todoist replaces the whole
 * list, so everything else stays, estimate and horizon tags included.
 */
export const withTagToggled = (labels: string[], name: string): string[] =>
  labels.includes(name) ? labels.filter((label) => label !== name) : [...labels, name];
