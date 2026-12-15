/**
 * A project's icon, carried inside its own description.
 *
 * Todoist's project has nowhere built-in for this — unlike the duration
 * estimate, which rides a real field by hiding inside a task's labels (see
 * `domain/estimates.ts`) — but unlike a task, a project does have one
 * free-form field of its own that syncs: `description`. The icon rides as an
 * HTML comment appended after whatever the description already says, on its
 * own line at the very end. An HTML comment because the description is
 * rendered as Markdown everywhere it is only read (`EditableDescription`),
 * where a comment draws nothing — the marker only becomes visible text where
 * the raw string is put in front of someone to edit, which is exactly where
 * `stripProjectIcon` is used to take it back out first.
 *
 * This makes the icon real Todoist data: it follows the account to another
 * browser, and shows up (as three harmless lines at the foot of the
 * description) in Todoist's own apps too.
 */

import { isProjectIconId } from './projectIconIds';

const MARKER = /\n{0,2}<!--\s*icon:([a-z0-9-]+)\s*-->\s*$/i;

/** The icon a project's description is carrying, if any. */
export function readProjectIcon(description: string | null | undefined): string | null {
  const match = (description ?? '').match(MARKER);
  return match && isProjectIconId(match[1]) ? match[1] : null;
}

/** The description with any icon marker taken back out — what a person should ever read or edit. */
export function stripProjectIcon(description: string | null | undefined): string {
  return (description ?? '').replace(MARKER, '');
}

/** The description to send Todoist: the visible text, the marker appended or removed. */
export function withProjectIcon(description: string, iconId: string | null): string {
  const base = stripProjectIcon(description).replace(/\s+$/, '');
  if (!iconId) return base;
  return base ? `${base}\n\n<!-- icon:${iconId} -->` : `<!-- icon:${iconId} -->`;
}

/**
 * Todoist's own project icons (its `icon` field, 49 names), and the Enhanced
 * icon each one is shown as. The list is closed on Todoist's side; a name
 * missing here (one Todoist adds later) simply shows nothing special.
 */
export const TODOIST_ICON_TO_ID: Record<string, string> = {
  briefcase: 'briefcase', folder: 'folder', diagram: 'pie-chart', headset: 'headset', microphone: 'mic',
  flag: 'flag', bullseye: 'target', house: 'house', heart: 'heart', airplane: 'plane', gift: 'gift',
  pin: 'pin', school_cap: 'graduation-cap', lightbulb: 'lightbulb', star: 'star',
  command_prompt: 'source-code', laptop: 'laptop', envelope: 'mail', calendar: 'calendar', person: 'user',
  sofa: 'sofa', cup_and_heat_waves: 'coffee', paintpalette: 'palette', broom: 'broom', sun_max: 'sun',
  moon: 'moon', beach_umbrella: 'beach', pizza: 'pizza', checkmark_line_3: 'check-square',
  basketball: 'basketball', face_smiling: 'smile', dog: 'dog', dollarsign: 'dollar',
  smartphone: 'smartphone', person_2: 'users', chart_line_uptrend_xyaxis_in_square: 'chart-up',
  laboratory_flask: 'flask', telescope: 'telescope', book: 'book-open-text', document: 'file-text',
  sparkles: 'sparkles', video: 'video', paintbrush: 'brush', puzzlepiece_extension: 'puzzle',
  clock: 'alarm-clock', pills: 'pill', birthday_cake: 'cake', stethoscope: 'stethoscope', apple: 'apple',
};

const ID_TO_TODOIST_ICON: Record<string, string> = Object.fromEntries(
  Object.entries(TODOIST_ICON_TO_ID).map(([name, id]) => [id, name]),
);

/** What carries a project's icon: Todoist's field, and the marker in the description. */
interface IconCarrier { description?: string | null; icon?: string | null }

/**
 * The icon to show for a project. Todoist's own field wins when it names an
 * icon Enhanced knows, so a change made in Todoist shows up here; otherwise
 * the marker in the description carries the Enhanced-only choice.
 */
export function projectIconOf(project: IconCarrier | null | undefined): string | null {
  if (!project) return null;
  const native = project.icon ? TODOIST_ICON_TO_ID[project.icon] : undefined;
  return native ?? readProjectIcon(project.description);
}

/**
 * The fields to send so a project wears `iconId`. An icon Todoist has goes to
 * its `icon` field and leaves no marker behind; an Enhanced-only icon clears
 * Todoist's field and rides in the description as before; no icon clears both.
 * `icon` is left out when it would not change, so saving something else never
 * touches it. `description` is the visible text, without any marker.
 */
export function projectIconFields(
  project: IconCarrier | null | undefined,
  description: string,
  iconId: string | null,
): { description: string; icon?: string | null } {
  const native = iconId ? ID_TO_TODOIST_ICON[iconId] ?? null : null;
  const fields: { description: string; icon?: string | null } = {
    description: withProjectIcon(description, native ? null : iconId),
  };
  if ((project?.icon ?? null) !== native) fields.icon = native;
  return fields;
}
