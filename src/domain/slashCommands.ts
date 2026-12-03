import { inlineSpans } from './inlineMarks';

/** Slash is available at the start of visible text or after visible whitespace. */
export function slashQuery(line: string, caret: number): { from: number; query: string } | null {
  const before = line.slice(0, caret);
  const match = /\/([^\s/]*)$/.exec(before);
  if (!match) return null;
  const from = caret - match[1].length - 1;
  const spans = inlineSpans(line);
  const hidden = spans.flatMap((span) => [span.open, span.close]);
  let previous = from - 1;
  while (previous >= 0 && hidden.some(([a, b]) => previous >= a && previous < b)) previous--;
  // At the end of formatted text, the closing marker is invisible and the
  // user is asking for the next block even if there is no trailing space.
  const atStyledEnd = spans.some((span) => span.kind !== 'link' && span.open[1] <= from && span.close[0] === caret);
  if (previous >= 0 && !/\s/.test(line[previous]) && !atStyledEnd) return null;
  return { from, query: match[1].toLocaleLowerCase() };
}

/** Remove formatting markers enclosing only the command, keeping other content intact. */
export function slashRange(line: string, from: number, to: number): { from: number; to: number } {
  let start = from, end = to;
  const spans = inlineSpans(line).sort((a, b) => (a.to - a.from) - (b.to - b.from));
  for (const span of spans) {
    if (span.kind === 'link') continue;
    if (span.open[1] === start && span.close[0] === end) { start = span.from; end = span.to; }
  }
  return { from: start, to: end };
}
