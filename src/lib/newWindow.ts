/**
 * Open a task, a project or a view in a window of its own (#667).
 *
 * Every destination already has an address (`#/project/…`), so a second window
 * is the same app pointed at it. Both windows share the local database and take
 * turns on the sync and network locks, so two windows do not double the
 * requests. A browser decides whether `popup` is honoured: some open a tab,
 * and a blocked popup falls back to a plain tab.
 */

const FEATURES = 'popup=yes,width=1180,height=820';

/** The app's own address for a hash route, query included. */
export function appUrl(hash: string, base: Location = window.location): string {
  return `${base.origin}${base.pathname}${hash.startsWith('#') ? hash : `#${hash}`}`;
}

export function hashForTask(id: string): string {
  return `#/week?task=${encodeURIComponent(id)}`;
}

export function hashForProject(id: string, viewId?: string): string {
  const base = `#/project/${encodeURIComponent(id)}`;
  return viewId ? `${base}?view=${encodeURIComponent(viewId)}` : base;
}

/** True when a window opened (a tab counts). */
export function openInNewWindow(hash: string): boolean {
  const url = appUrl(hash);
  // No "noopener" here: it makes window.open return null, which hides a block.
  const opened = window.open(url, '_blank', FEATURES) ?? window.open(url, '_blank');
  if (!opened) return false;
  try { opened.opener = null; } catch { /* a cross-origin window cannot be reached; it is ours, so this does not happen */ }
  return true;
}
