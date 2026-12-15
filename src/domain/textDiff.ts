/**
 * What changed between two texts, GitHub style: the words both share around
 * the edit stay as they are, and only the middle is marked (red before, green
 * after). Cut at word boundaries, so a changed word is shown whole.
 */
export interface TextDiff { pre: string; del: string; ins: string; post: string }

export function textDiff(from: string, to: string): TextDiff {
  const a = from.split(/(\s+)/);
  const b = to.split(/(\s+)/);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  return {
    pre: a.slice(0, start).join(''),
    del: a.slice(start, a.length - end).join(''),
    ins: b.slice(start, b.length - end).join(''),
    post: a.slice(a.length - end).join(''),
  };
}

/** The words around an edit, shortened to what is needed to place it: "… the end of the" rather than a paragraph. */
export function withContext(diff: TextDiff, reach = 36): TextDiff {
  const flat = (s: string) => s.replace(/\s+/g, ' ');
  const head = (s: string) => {
    const t = flat(s);
    if (t.length <= reach) return t;
    const cut = t.slice(t.length - reach);
    return `…${cut.slice(cut.indexOf(' ') + 1 || 0)}`;
  };
  const tail = (s: string) => {
    const t = flat(s);
    if (t.length <= reach) return t;
    const cut = t.slice(0, reach);
    return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : reach)}…`;
  };
  return { pre: head(diff.pre), del: flat(diff.del), ins: flat(diff.ins), post: tail(diff.post) };
}
