import { createPortal } from 'react-dom';
import { matchSlashCommands, slashQuery, slashRange } from '@/domain/slashCommands';
import { MarkdownLinkDialog } from './MarkdownLinkDialog';
import { Icon } from './Icon';
import { useEffect, useRef, useState } from 'react';
import {
  Annotation, EditorSelection, EditorState, RangeSetBuilder, StateEffect, Transaction,
  type Range,
} from '@codemirror/state';
import {
  Decoration, EditorView, ViewPlugin, WidgetType, drawSelection, keymap, placeholder as placeholderExt,
  type DecorationSet, type ViewUpdate,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, isolateHistory, redo, selectAll, undo } from '@codemirror/commands';
import { useT } from '@/hooks/useT';
import { openTodoistLink } from '@/hooks/useTodoistLinks';
import { inlineSpans, type InlineSpan } from '@/domain/inlineMarks';
import { richEnter, normalizeLink } from '@/domain/editorInput';
import { isLinkUrl, isWebUrl } from '@/domain/markdown';
import { pressEnter, readLine, type NoteLine } from '@/domain/descriptionLines';
import { itemText, pasteIntoItem, parseLines } from '@/domain/checklist';
import { splitPastedList } from '@/domain/pastedList';

/**
 * One Markdown surface for task descriptions (#157).
 *
 * The text is Markdown and is what is stored; the editor draws it as it is
 * written. Every line is formatted, the one the caret is on included: its
 * markers are hidden while editing, and a heading is still a heading. A task line is a real checkbox from the moment
 * it reads as one, and a click on it ticks it without moving the caret.
 *
 * It is a single editable surface, so selecting with the mouse or ⌘A, undo,
 * and the arrows are the browser's and CodeMirror's own, not the page's.
 */
export type EditorVariant = 'detail' | 'composer' | 'title';

interface MarkdownEditorProps {
  value: string;
  onChange: (next: string) => void;
  /** The caret left the field, or Escape / ⌘↵ was pressed in a description. */
  onCommit?: () => void;
  onCancel?: () => void;
  commitOnBlur?: boolean;
  placeholder: string;
  ariaLabel: string;
  autoFocus?: boolean;
  focusPoint?: { x: number; y: number } | null;
  /** A link shortcut pressed while the editor was still loading. */
  initialLinkSelection?: { from: number; to: number } | null;
  /** Previous plain value when a title switches to rich editing after formatting. */
  initialHistoryValue?: string | null;
  initialSelection?: { from: number; to: number } | null;
  onTitlePasteList?: (lines: string[], keepAsText: () => void) => void;
  onTitleCaret?: (position: number) => void;
  onTitleKeyDown?: (event: KeyboardEvent) => boolean;
  onTitleBlur?: () => void;
  titleSelectionRequest?: { at: number; revision: number } | null;
  titleMarks?: Array<{ start: number; end: number; kind?: string; tone?: string; refused?: unknown }>;
  onTitleClick?: (position: number) => void;
  variant?: EditorVariant;
  /** Whether a text may replace the current one; false cancels the edit. */
  accept?: (next: string, previous: string) => boolean;
  /** An edit was cancelled by `accept`, with the text it would have made. */
  onRefused?: (next: string) => void;
  /** Task lines get a × at their right end: a description's way to take one out. */
  removable?: boolean;
}

const External = Annotation.define<boolean>();
const RefreshTitleMarks = StateEffect.define<null>();

/* ---------------------------------------------------------------- widgets */

class CheckWidget extends WidgetType {
  constructor(readonly checked: boolean, readonly label: string) { super(); }
  eq(other: CheckWidget) { return other.checked === this.checked && other.label === this.label; }
  toDOM(view: EditorView) {
    const box = document.createElement('span');
    box.className = 'md-check';
    box.setAttribute('role', 'checkbox');
    box.setAttribute('aria-checked', String(this.checked));
    box.setAttribute('aria-label', this.label);
    box.innerHTML = '<span class="checkbox"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
      + 'stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></span>';
    // The caret stays where it was: ticking a box is not a click into the line.
    box.addEventListener('mousedown', (event) => event.preventDefault());
    box.addEventListener('click', (event) => {
      event.preventDefault();
      const at = view.posAtDOM(box);
      const line = view.state.doc.lineAt(at);
      const task = /^( {0,3})([-*]) \[([ xX])\]/.exec(line.text);
      if (!task) return;
      const mark = line.from + task[1].length + 3;
      view.dispatch({ changes: { from: mark, to: mark + 1, insert: task[3] === ' ' ? 'x' : ' ' } });
    });
    return box;
  }
  ignoreEvent() { return true; }
}

class BulletWidget extends WidgetType {
  eq() { return true; }
  toDOM() {
    const dot = document.createElement('span');
    dot.className = 'md-dot';
    dot.textContent = '•';
    dot.setAttribute('aria-hidden', 'true');
    return dot;
  }
}

class RemoveWidget extends WidgetType {
  constructor(readonly label: string) { super(); }
  eq(other: RemoveWidget) { return other.label === this.label; }
  toDOM(view: EditorView) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'checkdel';
    button.setAttribute('aria-label', this.label);
    button.title = this.label;
    button.innerHTML = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
      + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', (event) => {
      event.preventDefault();
      const line = view.state.doc.lineAt(view.posAtDOM(button));
      // The line and one of its line breaks, so no empty line is left behind.
      const from = line.number < view.state.doc.lines ? line.from : Math.max(0, line.from - 1);
      const to = line.number < view.state.doc.lines ? line.to + 1 : line.to;
      view.dispatch({ changes: { from, to }, selection: { anchor: Math.min(from, view.state.doc.length - (to - from)) } });
      view.focus();
    });
    /* The button is placed by the line, at its right edge. This holder takes no room and stays where the text
       ends, so a caret at the end of an empty item is measured there and not beside the button. */
    const holder = document.createElement('span');
    holder.className = 'checkdel-holder';
    holder.appendChild(button);
    return holder;
  }
  ignoreEvent() { return true; }
}

const HIDDEN = Decoration.replace({});

/* ------------------------------------------------------------ decorations */

const markClass: Record<InlineSpan['kind'], string> = {
  strong: 'md-strong', em: 'md-em', del: 'md-del', code: 'md-code', link: 'md-link',
};

interface Labels { tick: string; remove: string }

function buildDecorations(view: EditorView, labels: Labels, removable: boolean, title = false, titleMarks: MarkdownEditorProps['titleMarks'] = []): DecorationSet {
  const { state } = view;
  const builder = new RangeSetBuilder<Decoration>();
  const sel = state.selection.main;
  const first = view.hasFocus ? state.doc.lineAt(sel.from).number : -1;
  const last = view.hasFocus ? state.doc.lineAt(sel.to).number : -1;

  for (let n = 1; n <= state.doc.lines; n += 1) {
    const line = state.doc.line(n);
    const note: NoteLine = title ? { kind: 'paragraph', prefix: '', text: line.text } : readLine(line.text);
    const active = n >= first && n <= last;
    const classes = ['md-line'];
    if (!line.text.trim()) {
      classes.push('md-empty');
      const previous = n > 1 ? readLine(state.doc.line(n - 1).text) : null;
      const next = n < state.doc.lines ? readLine(state.doc.line(n + 1).text) : null;
      if (next?.level) classes.push('md-before-heading');
      else if (previous?.level) classes.push('md-after-heading');
    }
    if (note.kind !== 'paragraph') classes.push(`md-${note.kind}`);
    if (note.level) classes.push(`md-h${note.level}`);
    if (note.checked) classes.push('md-done');
    if (active) classes.push('md-active');
    builder.add(line.from, line.from, Decoration.line({ class: classes.join(' ') }));

    // Everything on this line that is not a plain word, in the order it sits.
    const marks: Array<Range<Decoration>> = [];
    const prefixEnd = line.from + note.prefix.length;
    if (note.prefix) {
      if (note.kind === 'task') {
        marks.push(Decoration.replace({ widget: new CheckWidget(note.checked === true, labels.tick) }).range(line.from, prefixEnd));
      } else if (note.kind === 'bullet') {
        marks.push(Decoration.replace({ widget: new BulletWidget() }).range(line.from, prefixEnd));
      } else if (note.kind === 'number') {
        marks.push(Decoration.mark({ class: 'md-num' }).range(line.from, prefixEnd));
      } else {
        marks.push(HIDDEN.range(line.from, prefixEnd));
      }
    }
    const spans = inlineSpans(note.text);
    for (const span of spans) {
      const base = prefixEnd;
      const from = base + span.from;
      const to = base + span.to;
      const [oa, ob] = [base + span.open[0], base + span.open[1]];
      const [ca, cb] = [base + span.close[0], base + span.close[1]];
      const syntax = HIDDEN;
      if (oa < ob) marks.push(syntax.range(oa, ob));
      if (ob < ca) marks.push(Decoration.mark({ class: markClass[span.kind], attributes: span.href ? { 'data-href': span.href } : undefined }).range(ob, ca));
      else if (oa === ob && ca === cb && from < to) marks.push(Decoration.mark({ class: markClass[span.kind], attributes: span.href ? { 'data-href': span.href } : undefined }).range(from, to));
      if (ca < cb) marks.push(syntax.range(ca, cb));
    }
    if (title) for (const mark of titleMarks) {
      if (!mark.kind || mark.kind === 'link' || mark.refused || mark.start < line.from || mark.end > line.to || mark.start >= mark.end) continue;
      marks.push(Decoration.mark({ class: `nmark ${mark.kind}`, attributes: mark.tone ? { style: `--mark:${mark.tone}` } : undefined }).range(mark.start, mark.end));
    }
    // A formatting shortcut at an empty caret is already rich, before the first letter.
    if (active && sel.empty) {
      const caret = sel.head - prefixEnd;
      for (const marker of ['**', '__', '~~', '`', '*']) {
        const from = caret - marker.length;
        const to = caret + marker.length;
        if (from < 0 || to > note.text.length || spans.some((span) => from < span.to && to > span.from)) continue;
        if (note.text.slice(from, caret) === marker && note.text.slice(caret, to) === marker) {
          marks.push(HIDDEN.range(prefixEnd + from, prefixEnd + caret));
          marks.push(HIDDEN.range(prefixEnd + caret, prefixEnd + to));
          break;
        }
      }
    }
    if (removable && note.kind === 'task') {
      marks.push(Decoration.widget({ widget: new RemoveWidget(labels.remove), side: 1 }).range(line.to));
    }
    marks.sort((a, b) => a.from - b.from || a.value.startSide - b.value.startSide);
    for (const mark of marks) builder.add(mark.from, mark.to, mark.value);
  }
  return builder.finish();
}

/* ------------------------------------------------------------------ edits */

/** The smallest change that turns `from` into `to`, so the caret and the undo history stay where they are. */
function diff(from: string, to: string) {
  let start = 0;
  const max = Math.min(from.length, to.length);
  while (start < max && from[start] === to[start]) start += 1;
  let endFrom = from.length;
  let endTo = to.length;
  while (endFrom > start && endTo > start && from[endFrom - 1] === to[endTo - 1]) { endFrom -= 1; endTo -= 1; }
  return { from: start, to: endFrom, insert: to.slice(start, endTo) };
}

/** Wraps the selection in a marker, or takes it off when it is already wrapped. */
function toggleWrap(marker: string) {
  return (view: EditorView): boolean => {
    const { state } = view;
    view.dispatch(state.changeByRange((range) => {
      const w = marker.length;
      const before = state.sliceDoc(Math.max(0, range.from - w), range.from);
      const after = state.sliceDoc(range.to, range.to + w);
      if (!range.empty && range.to - range.from > 2 * w && state.sliceDoc(range.from, range.from + w) === marker && state.sliceDoc(range.to - w, range.to) === marker) {
        return {
          changes: [{ from: range.from, to: range.from + w }, { from: range.to - w, to: range.to }],
          range: EditorSelection.range(range.anchor <= range.head ? range.from : range.to - 2 * w, range.anchor <= range.head ? range.to - 2 * w : range.from),
        };
      }
      if (before === marker && after === marker) {
        return {
          changes: [{ from: range.from - w, to: range.from }, { from: range.to, to: range.to + w }],
          range: EditorSelection.range(range.anchor - w, range.head - w),
        };
      }
      if (range.empty) {
        const line = state.doc.lineAt(range.head);
        const span = inlineSpans(line.text).find((span) =>
          line.from + span.open[1] <= range.head && range.head <= line.from + span.to
          && state.sliceDoc(line.from + span.open[0], line.from + span.open[1]) === marker);
        if (span) {
          const closing = line.from + span.close[0];
          if (range.head >= closing) return { range: EditorSelection.cursor(line.from + span.to) };
          return { changes: { from: range.head, insert: marker + marker }, range: EditorSelection.cursor(range.head + w) };
        }
        return {
          changes: { from: range.from, insert: marker + marker },
          range: EditorSelection.cursor(range.from + w),
        };
      }
      return {
        changes: [{ from: range.from, insert: marker }, { from: range.to, insert: marker }],
        range: EditorSelection.range(range.anchor + w, range.head + w),
      };
    }));
    return true;
  };
}

/** Change selected blocks without losing the selected words. */
function toggleLines(view: EditorView, prefix: string) {
  const { state } = view;
  const range = state.selection.main;
  const first = state.doc.lineAt(range.from).number;
  const last = state.doc.lineAt(range.to > range.from ? range.to - 1 : range.to).number;
  const lines = Array.from({ length: last - first + 1 }, (_, index) => state.doc.line(first + index));
  const prefixes = lines.map((line) => readLine(line.text).prefix);
  const remove = prefixes.every((p) => prefix === '1. ' ? /^\d+[.)] $/.test(p) : prefix === '- [ ] ' ? /^[-*] \[([ xX])\] $/.test(p) : p === prefix);
  const changes = state.changes(lines.map((line, index) => ({ from: line.from, to: line.from + prefixes[index].length, insert: remove ? '' : prefix === '1. ' ? `${index + 1}. ` : prefix })));
  view.dispatch({ changes, selection: EditorSelection.range(changes.mapPos(range.anchor, 1), changes.mapPos(range.head, 1)), userEvent: 'input' });
}

/** Delete selected visible words together with their hidden formatting markers. */
function deleteSelection(view: EditorView): boolean {
  const { state } = view;
  const range = state.selection.main;
  if (range.empty) return false;
  let from = range.from;
  let to = range.to;
  for (let n = state.doc.lineAt(from).number; n <= state.doc.lineAt(to).number; n += 1) {
    const line = state.doc.line(n);
    const note = readLine(line.text);
    const base = line.from + note.prefix.length;
    for (const span of inlineSpans(note.text)) {
      if (from <= base + span.open[1] && to >= base + span.close[0]) {
        from = Math.min(from, base + span.from);
        to = Math.max(to, base + span.to);
      }
    }
  }
  view.dispatch({ changes: { from, to }, selection: { anchor: from }, userEvent: 'delete.selection' });
  return true;
}

/** Enter carries a list on, and on an empty item ends it. */
function enter(view: EditorView, carryLists = true): boolean {
  const { state } = view;
  const sel = state.selection.main;
  if (!sel.empty) {
    let from = sel.from;
    let to = sel.to;
    const first = state.doc.lineAt(from);
    const last = state.doc.lineAt(to);
    for (let n = first.number; n <= last.number; n++) {
      const line = state.doc.line(n);
      for (const span of inlineSpans(line.text)) {
        if (from <= line.from + span.open[1] && to >= line.from + span.close[0]) {
          from = Math.min(from, line.from + span.from);
          to = Math.max(to, line.from + span.to);
        }
      }
    }
    const merged = state.sliceDoc(first.from, from) + state.sliceDoc(to, last.to);
    const result = richEnter(merged, from - first.from, carryLists ? pressEnter : (text, caret) => ({ line: text.slice(0, caret), next: text.slice(caret), caret: 0 }));
    const insert = result.next === null ? result.line : `${result.line}\n${result.next}`;
    const caret = first.from + (result.next === null ? 0 : result.line.length + 1) + result.caret;
    view.dispatch({ changes: { from: first.from, to: last.to, insert }, selection: { anchor: caret }, userEvent: 'input', annotations: isolateHistory.of('full') });
    return true;
  }
  const line = state.doc.lineAt(sel.head);
  const result = richEnter(line.text, sel.head - line.from, carryLists ? pressEnter : (text, caret) => ({ line: text.slice(0, caret), next: text.slice(caret), caret: 0 }));
  if (result.next === null) {
    view.dispatch({
      changes: { from: line.from, to: line.to, insert: result.line },
      selection: { anchor: line.from + result.caret },
      userEvent: 'input',
      annotations: isolateHistory.of('full'),
    });
  } else {
    view.dispatch({
      changes: { from: line.from, to: line.to, insert: `${result.line}\n${result.next}` },
      selection: { anchor: line.from + result.line.length + 1 + result.caret },
      userEvent: 'input',
      annotations: isolateHistory.of('full'),
    });
  }
  return true;
}

/**
 * Home goes to the start of the words, after the box or the bullet, and a
 * second Home to the start of the line. A wrapped line's other rows keep the
 * browser's own Home.
 */
const home = (extend: boolean) => (view: EditorView): boolean => {
  const range = view.state.selection.main;
  const line = view.state.doc.lineAt(range.head);
  const start = line.from + readLine(line.text).prefix.length;
  if (start === line.from) return false;
  if (view.moveToLineBoundary(range, false, true).head !== line.from) return false;
  const to = range.head > start ? start : line.from;
  view.dispatch({ selection: extend ? EditorSelection.range(range.anchor, to) : EditorSelection.cursor(to), scrollIntoView: true });
  return true;
};

/** Shift+Enter is a plain new line: no marker is carried on. */
function plainEnter(view: EditorView): boolean {
  return enter(view, false);
}

/**
 * `[]` or `[ ]` and a space at the start of a line, with or without the
 * bullet in front of them, is a task as soon as the space is typed.
 */
const taskTyping = EditorView.inputHandler.of((view, from, to, text) => {
  if (text !== ' ') return false;
  const line = view.state.doc.lineAt(from);
  const before = line.text.slice(0, from - line.from);
  const match = /^( {0,3})(?:[-*] )?\[ ?\]$/.exec(before);
  if (!match) return false;
  const prefix = `${match[1]}- [ ] `;
  view.dispatch({
    changes: { from: line.from, to, insert: prefix },
    selection: { anchor: line.from + prefix.length },
    userEvent: 'input.type',
  });
  return true;
});

/* -------------------------------------------------------------- component */

/** The keys the editor has no use for: Enter is its own, and ⌘↵ and Escape belong to the field around it. */
const baseKeymap = defaultKeymap.filter((binding) => !/Enter|Escape/.test(`${binding.key ?? ''}${binding.mac ?? ''}`));

export function MarkdownEditor({
  value, onChange, onCommit, onCancel, commitOnBlur = true, placeholder, ariaLabel, autoFocus = false, focusPoint, variant = 'detail',
  accept, onRefused, removable = false, initialLinkSelection, initialHistoryValue, initialSelection, onTitlePasteList, onTitleCaret, onTitleKeyDown, onTitleBlur, titleSelectionRequest, titleMarks, onTitleClick,
}: MarkdownEditorProps) {
  const { t } = useT();
  const host = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const linking = useRef(false);
  const [floating, setFloating] = useState<{ left: number; top: number } | null>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const linkRange = useRef({ from: 0, to: 0 });
  const openLink = () => {
    const editor = view.current;
    if (!editor) return;
    const range = editor.state.selection.main;
    linkRange.current = { from: range.from, to: range.to };
    const line = editor.state.doc.lineAt(range.from);
    const existing = inlineSpans(line.text).find((span) => span.kind === 'link' && line.from + span.open[1] <= range.from && line.from + span.close[0] >= range.to);
    if (existing) linkRange.current = { from: line.from + existing.from, to: line.from + existing.to };
    setLinkText(existing ? editor.state.sliceDoc(line.from + existing.open[1], line.from + existing.close[0]) : editor.state.sliceDoc(range.from, range.to));
    setLinkUrl(existing?.href ?? '');
    linking.current = true;
    setLinkOpen(true);
  };
  const view = useRef<EditorView | null>(null);
  const [slash, setSlash] = useState<{ from: number; to: number; query: string; left: number; top: number } | null>(null);
  const slashRef = useRef<typeof slash>(null);
  const slashDismissed = useRef<number | null>(null);
  const slashIndex = useRef(0);
  const [slashSelectionVersion, redrawSlash] = useState(0);
  const slashMenu = useRef<HTMLDivElement>(null);
  const slashCommands = [
    { key: 'h1', icon: 'heading1', insert: '# ', detail: t('slash.heading') },
    { key: 'h2', icon: 'heading2', insert: '## ', detail: t('slash.subheading') },
    { key: 'checklist', icon: 'tasks', insert: '- [ ] ', detail: t('slash.checklist') },
    { key: 'quote', icon: 'quote', insert: '> ', detail: t('slash.quote') },
    { key: 'code', icon: 'code', insert: '``', caret: 1, detail: t('slash.code') },
    { key: 'link', icon: 'link', insert: '', detail: t('slash.link') },
    { key: 'bullets', icon: 'list', insert: '- ', detail: t('slash.bullets') },
    { key: 'numbered', icon: 'list-ordered', insert: '1. ', detail: t('slash.numbered') },
  ] as const;
  const commandsRef = useRef(slashCommands);
  commandsRef.current = slashCommands;
  const matchingSlash = (query: string) => {
    return matchSlashCommands(commandsRef.current, query, (command) => t(`editor.${command.key}`));
  };
  const matchingRef = useRef(matchingSlash);
  matchingRef.current = matchingSlash;
  const closeSlash = () => { slashRef.current = null; setSlash(null); };
  const applySlash = (editor: EditorView, index: number) => {
    const current = slashRef.current;
    if (!current) return false;
    const command = matchingRef.current(current.query)[index];
    if (!command) return false;
    closeSlash();
    const line = editor.state.doc.lineAt(current.from);
    const span = slashRange(line.text, current.from - line.from, current.to - line.from);
    const from = line.from + span.from;
    let to = line.from + span.to;
    const block = ['h1', 'h2', 'bullets', 'numbered', 'checklist', 'quote'].includes(command.key);
    // A new block cannot start inside a Markdown span. Close each active span
    // before the line break; if no text follows the command, consume its old close.
    const active = block ? inlineSpans(line.text).filter((mark) => mark.kind !== 'link'
      && mark.open[1] <= span.from && mark.close[0] >= span.to && mark.from < span.from).reverse() : [];
    const closing = active.map((mark) => line.text.slice(...mark.close)).join('');
    let reopen = '';
    if (active.length) {
      let end = span.to;
      for (const mark of active) { if (mark.close[0] === end) end = mark.close[1]; else break; }
      if (end === active[active.length - 1].to) to = line.from + end;
      else reopen = [...active].reverse().map((mark) => line.text.slice(...mark.open)).join('');
    }
    const prefix = block && editor.state.sliceDoc(line.from, from).trim() ? closing + '\n' : '';
    const caret = 'caret' in command ? command.caret : command.insert.length;
    editor.dispatch({ changes: { from, to, insert: prefix + command.insert + reopen },
      selection: { anchor: from + prefix.length + caret }, userEvent: 'input' });
    editor.focus();
    if (command.key === 'link') openLink();
    return true;
  };
  const applySlashRef = useRef(applySlash);
  applySlashRef.current = applySlash;
  // The latest of everything the editor calls back into, so it is built once.
  const live = useRef({ onChange, onCommit, onCancel, commitOnBlur, accept, onRefused, variant, onTitlePasteList, onTitleCaret, onTitleKeyDown, onTitleBlur, titleMarks, onTitleClick });
  live.current = { onChange, onCommit, onCancel, commitOnBlur, accept, onRefused, variant, onTitlePasteList, onTitleCaret, onTitleKeyDown, onTitleBlur, titleMarks, onTitleClick };
  const labels = useRef<Labels>({ tick: t('checklist.tick'), remove: t('checklist.remove') });
  labels.current = { tick: t('checklist.tick'), remove: t('checklist.remove') };
  const initial = useRef({ value, ariaLabel, placeholder, autoFocus, focusPoint, removable, initialLinkSelection, initialHistoryValue, initialSelection });

  useEffect(() => {
    let disposing = false;
    const { value: first, ariaLabel: label, placeholder: hint, autoFocus: focus, focusPoint: point, removable: del, initialLinkSelection: pendingLink, initialHistoryValue: previousTitle, initialSelection: selectedTitle } = initial.current;

    const formatting = ViewPlugin.fromClass(class {
      decorations: DecorationSet;
      constructor(v: EditorView) { this.decorations = buildDecorations(v, labels.current, del, live.current.variant === 'title', live.current.titleMarks); }
      update(update: ViewUpdate) {
        if (update.docChanged || update.selectionSet || update.focusChanged || update.viewportChanged || update.transactions.some((tr) => tr.effects.some((effect) => effect.is(RefreshTitleMarks)))) {
          this.decorations = buildDecorations(update.view, labels.current, del, live.current.variant === 'title', live.current.titleMarks);
        }
      }
    }, {
      decorations: (plugin) => plugin.decorations,
      provide: (plugin) => EditorView.atomicRanges.of((v) => v.plugin(plugin)?.decorations.update({ filter: (from, to, decoration) => from < to && !decoration.spec.class }) ?? Decoration.none),
    });

    const state = EditorState.create({
      doc: (previousTitle ?? first).replace(/\r\n?/g, '\n'),
      extensions: [
        history(),
        drawSelection(),
        EditorView.lineWrapping,
        placeholderExt(hint),
        EditorView.contentAttributes.of({
          'aria-label': label, 'aria-multiline': live.current.variant === 'title' ? 'false' : 'true', spellcheck: 'true', autocapitalize: 'sentences',
        }),
        formatting,
        ...(live.current.variant === 'title' ? [] : [taskTyping]),
        // An edit the host refuses is cancelled where it is made, before anything has changed.
        EditorState.transactionFilter.of((tr) => {
          if (!tr.docChanged || tr.annotation(External)) return tr;
          const next = tr.newDoc.toString();
          const previous = tr.startState.doc.toString();
          if (live.current.variant === 'title' && /[\r\n]/.test(next)) return [];
          if (live.current.accept && !live.current.accept(next, previous)) {
            live.current.onRefused?.(next);
            return [];
          }
          return tr;
        }),
        keymap.of([
          { key: 'Escape', run: () => { if (!slashRef.current) return false; slashDismissed.current = slashRef.current.from; closeSlash(); return true; } },
          { key: 'ArrowDown', run: () => { const current = slashRef.current; if (!current) return false; const count = matchingRef.current(current.query).length; if (count) slashIndex.current = (slashIndex.current + 1) % count; redrawSlash((n) => n + 1); return true; } },
          { key: 'ArrowUp', run: () => { const current = slashRef.current; if (!current) return false; const count = matchingRef.current(current.query).length; if (count) slashIndex.current = (slashIndex.current + count - 1) % count; redrawSlash((n) => n + 1); return true; } },
          { key: 'Shift-Enter', run: () => live.current.variant === 'title' },
          { key: 'Enter', run: (editor) => {
            if (live.current.variant === 'title') { live.current.onCommit?.(); return true; }
            return slashRef.current ? (applySlashRef.current(editor, slashIndex.current) || true) : false;
          } },
          { key: 'Backspace', run: deleteSelection },
          { key: 'Delete', run: deleteSelection },
          { key: 'Enter', run: enter, shift: plainEnter },
          { key: 'Home', run: home(false), shift: home(true) },
          { key: 'Mod-b', run: toggleWrap('**') },
          { key: 'Mod-i', run: toggleWrap('*') },
          { key: 'Mod-k', run: () => { openLink(); return true; } },
          { key: 'Ctrl-a', run: selectAll },
          { key: 'Ctrl-b', run: toggleWrap('**') },
          { key: 'Ctrl-i', run: toggleWrap('*') },
          { key: 'Ctrl-k', run: () => { openLink(); return true; } },
          { key: 'Ctrl-z', run: undo },
          { key: 'Ctrl-Shift-z', run: redo },
          { key: 'Ctrl-y', run: redo },
          ...historyKeymap,
          ...baseKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (live.current.variant === 'title' && (update.selectionSet || update.docChanged)) live.current.onTitleCaret?.(update.state.selection.main.head);
          if (update.docChanged || update.selectionSet || update.focusChanged) {
            const editor = update.view;
            const range = editor.state.selection.main;
            const line = editor.state.doc.lineAt(range.head);
            const match = live.current.variant !== 'title' && range.empty && editor.hasFocus ? slashQuery(line.text, range.head - line.from) : null;
            const from = match ? line.from + match.from : null;
            if (from === null || slashDismissed.current === from) {
              if (from === null) slashDismissed.current = null;
              if (slashRef.current) closeSlash();
            } else {
              if (slashRef.current?.query !== match!.query) slashIndex.current = 0;
              // Keyboard input can arrive before the positioning measurement completes.
              slashRef.current = { from, to: range.head, query: match!.query, left: slashRef.current?.left ?? 8, top: slashRef.current?.top ?? 8 };
              editor.requestMeasure({ read: (v) => range.head <= v.state.doc.length ? v.coordsAtPos(range.head) : null, write: (coords) => {
                if (!coords || disposing || slashRef.current?.from !== from || slashRef.current?.to !== range.head || slashRef.current?.query !== match!.query) return;
                const next = { from, to: range.head, query: match!.query, left: Math.max(8, Math.min(coords.left, window.innerWidth - 296)), top: coords.bottom + 6 + Math.min(420, window.innerHeight * .65) > window.innerHeight ? Math.max(8, coords.top - Math.min(420, window.innerHeight * .65) - 6) : coords.bottom + 6 };
                slashRef.current = next; setSlash(next);
              } });
            }
          }
          if (update.selectionSet || update.focusChanged || update.docChanged) {
            update.view.requestMeasure({ read: (editor) => {
              const range = editor.state.selection.main;
              if (range.empty || !editor.hasFocus || live.current.variant === 'composer') return null;
              const a = editor.coordsAtPos(range.from);
              const b = editor.coordsAtPos(range.to);
              if (!a || !b) return null;
              const width = Math.min(510, window.innerWidth - 16);
              return { left: Math.max(width / 2 + 8, Math.min(window.innerWidth - width / 2 - 8, (a.left + b.right) / 2)), top: a.top < 70 ? b.bottom + 66 : a.top - 8 };
            }, write: (rect) => { if (!disposing) setFloating(rect); } });
          }
          if (update.docChanged && !update.transactions.some((tr) => tr.annotation(External))) {
            live.current.onChange(update.state.doc.toString());
          }
        }),
        EditorView.domEventHandlers({
          keydown(event) {
            if (live.current.variant === 'title' && live.current.onTitleKeyDown?.(event)) return true;
            const mod = event.metaKey || event.ctrlKey;
            if (live.current.variant === 'title' && event.key === 'Escape' && !live.current.onCancel) return false;
            // The note's own undo is not the app's.
            if (event.key !== 'Escape' || live.current.variant !== 'composer') event.stopPropagation();
            if (live.current.variant === 'composer') return false;
            if (event.key === 'Escape' || (event.key === 'Enter' && mod)) {
              event.preventDefault();
              event.stopPropagation();
              if (event.key === 'Escape' && live.current.onCancel) live.current.onCancel();
              else live.current.onCommit?.();
              (event.target as HTMLElement).blur();
              return true;
            }
            return false;
          },
          blur(event) {
            const next = event.relatedTarget as Node | null;
            // StrictMode destroys and recreates effects; that blur is not a user leaving the field.
            if (disposing || linking.current || (next && (host.current?.contains(next) || toolbar.current?.contains(next)))) return false;
            if (live.current.variant === 'title') live.current.onTitleBlur?.();
            if (live.current.commitOnBlur) live.current.onCommit?.();
            return false;
          },
          paste(event, editor) {
            // Several lines pasted into a task are several tasks, not one line with breaks in it.
            let pasted = event.clipboardData?.getData('text/plain') ?? '';
            if (live.current.variant === 'title' && /[\r\n]/.test(pasted)) {
              event.preventDefault();
              const original = pasted;
              pasted = pasted.split(/\r\n|\r|\n/).map((line) => line.trim()).filter(Boolean).join(' ');
              const range = editor.state.selection.main;
              const keep = () => editor.dispatch({ changes: { from: range.from, to: range.to, insert: pasted }, selection: { anchor: range.from + pasted.length }, userEvent: 'input.paste' });
              const lines = splitPastedList(original);
              if (lines && live.current.onTitlePasteList) live.current.onTitlePasteList(lines, keep);
              else keep();
              return true;
            }
            const html = event.clipboardData?.getData('text/html') ?? '';
            /* Rich text often supplies only link labels in text/plain. Recover
               URLs from anchors without changing the surrounding plain text. */
            if (html && !/\[[^\]]+\]\([^)]+\)/.test(pasted)) {
              const doc = new DOMParser().parseFromString(html, 'text/html');
              let cursor = 0;
              let result = '';
              for (const anchor of doc.querySelectorAll('a[href]')) {
                const label = anchor.textContent ?? '';
                const href = anchor.getAttribute('href') ?? '';
                const at = label ? pasted.indexOf(label, cursor) : -1;
                if (at < 0 || !isLinkUrl(href)) continue;
                result += pasted.slice(cursor, at) + `[${label.replace(/\[/g, '\\[').replace(/\]/g, '\\]')}](${href.replace(/\)/g, '%29')})`;
                cursor = at + label.length;
              }
              if (cursor) {
                pasted = result + pasted.slice(cursor);
                event.preventDefault();
                const selected = editor.state.selection.main;
                editor.dispatch({ changes: { from: selected.from, to: selected.to, insert: pasted }, selection: { anchor: selected.from + pasted.length }, userEvent: 'input.paste' });
                return true;
              }
            }
            const address = pasted.trim();
            const selected = editor.state.selection.main;
            if (!selected.empty && normalizeLink(address)) {
              event.preventDefault();
              const label = editor.state.sliceDoc(selected.from, selected.to);
              const text = `[${label}](${normalizeLink(address)!.replace(/\)/g, '%29')})`;
              editor.dispatch({ changes: { from: selected.from, to: selected.to, insert: text }, selection: { anchor: selected.from + text.length }, userEvent: 'input.paste' });
              return true;
            }
            if (!/[\r\n]/.test(pasted)) return false;
            const range = editor.state.selection.main;
            const line = editor.state.doc.lineAt(range.from);
            const note = readLine(line.text);
            if (note.kind !== 'task' || editor.state.doc.lineAt(range.to).number !== line.number) return false;
            const doc = editor.state.doc.toString();
            const offset = (at: number) => Math.max(0, at - line.from - note.prefix.length);
            const result = pasteIntoItem(doc, line.number - 1, offset(range.from), offset(range.to), pasted.replace(/\r\n?/g, '\n'));
            event.preventDefault();
            if (!result) return true;
            const target = parseLines(result.description)[result.line];
            const lineStart = result.description.split('\n').slice(0, result.line).join('\n').length + (result.line > 0 ? 1 : 0);
            const caret = lineStart + (target.item ? target.text.length - itemText(target.item).length + result.caret : result.caret);
            editor.dispatch({ changes: diff(doc, result.description), selection: { anchor: caret }, userEvent: 'input.paste', scrollIntoView: true });
            return true;
          },
          mousedown(event, editor) {
            if (live.current.variant === 'title' && !event.ctrlKey && !event.metaKey) {
              const position = editor.posAtCoords({ x: event.clientX, y: event.clientY });
              if (position !== null) live.current.onTitleClick?.(position);
            }
            // ⌘ or Ctrl and a click on a link opens it; a plain click puts the caret in.
            const link = (event.target as HTMLElement).closest<HTMLElement>('.md-link[data-href]');
            if ((event.metaKey || event.ctrlKey) && link?.dataset.href) {
              event.preventDefault();
              /* ⌘-click on a link to a Todoist item the app has opens it here (#419). */
              if (openTodoistLink(link.dataset.href)) return true;
              if (isWebUrl(link.dataset.href)) window.open(link.dataset.href, '_blank', 'noopener,noreferrer');
              else window.location.assign(link.dataset.href);
              return true;
            }
            return false;
          },
        }),
      ],
    });

    const editor = new EditorView({ state, parent: content.current! });
    view.current = editor;
    if (previousTitle !== null && previousTitle !== undefined && previousTitle !== first) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: first }, annotations: isolateHistory.of('full'), userEvent: 'input' });
    }
    if (focus) {
      editor.contentDOM.focus({ preventScroll: true });
      const position = point ? editor.posAtCoords(point) : null;
      editor.dispatch({ selection: pendingLink || selectedTitle
        ? { anchor: Math.min((pendingLink ?? selectedTitle)!.from, editor.state.doc.length), head: Math.min((pendingLink ?? selectedTitle)!.to, editor.state.doc.length) }
        : { anchor: position ?? editor.state.doc.length } });
    }
    if (pendingLink) openLink();
    return () => { disposing = true; view.current = null; editor.destroy(); };
  }, []);

  /* What the page holds changed behind the editor (an edit on another device,
     a draft put back): brought in as the smallest change, without a new step
     of undo and without taking the caret. */
  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const current = editor.state.doc.toString();
    const wanted = value.replace(/\r\n?/g, '\n');
    if (current === wanted) return;
    editor.dispatch({
      changes: diff(current, wanted),
      annotations: [External.of(true), Transaction.addToHistory.of(false)],
    });
  }, [value]);

  useEffect(() => {
    if (variant === 'title' && view.current) view.current.dispatch({ effects: RefreshTitleMarks.of(null) });
  }, [titleMarks, variant]);

  useEffect(() => {
    const editor = view.current;
    if (!editor || !titleSelectionRequest) return;
    editor.dispatch({ selection: { anchor: Math.min(titleSelectionRequest.at, editor.state.doc.length) } });
    editor.focus();
  }, [titleSelectionRequest]);

  useEffect(() => {
    const menu = slashMenu.current;
    const selected = menu?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!menu || !selected) return;
    const box = menu.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    if (item.bottom > box.bottom) menu.scrollTop += item.bottom - box.bottom;
    else if (item.top < box.top) menu.scrollTop -= box.top - item.top;
  }, [slashSelectionVersion, slash]);

  const closeLink = () => {
    linking.current = false;
    setLinkOpen(false);
    view.current?.focus();
  };
  const applyLink = () => {
    const editor = view.current;
    if (!editor || !normalizeLink(linkUrl)) return;
    const { from, to } = linkRange.current;
    const url = normalizeLink(linkUrl)!.replace(/\)/g, '%29');
    const label = (linkText.trim() || url).replace(/\[/g, '\\[').replace(/\]/g, '\\]');
    const text = `[${label}](${url})`;
    editor.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input' });
    closeLink();
  };

  return <div ref={host} className={`mdedit ${variant}`} data-editor={variant}
    onMouseDown={(event) => {
      if (event.target === event.currentTarget || event.target === content.current) { event.preventDefault(); view.current?.focus(); }
    }}>
    <div ref={content} className="md-content" />
    {slash && createPortal(<div ref={slashMenu} className="md-slash" role="listbox" aria-label={t('slash.title')}
      style={{ left: slash.left, top: slash.top }}>
      <div className="md-slash-title">{t('slash.title')}</div>
      {matchingSlash(slash.query).map((command, index) => <button type="button" key={command.key}
        role="option" aria-selected={index === slashIndex.current} onMouseDown={(event) => event.preventDefault()}
        onClick={() => { if (view.current) applySlash(view.current, index); }}>
        <span className="md-slash-icon"><Icon name={command.icon} /></span>
        <span><strong>{t(`editor.${command.key}`)}</strong><small>{command.detail}</small></span>
      </button>)}
      {matchingSlash(slash.query).length === 0 && <div className="md-slash-empty">{t('slash.empty')}</div>}
    </div>, document.body)}
    {floating && variant !== 'composer' && !linkOpen && createPortal(
      <div ref={toolbar} className="md-toolbar" style={floating} role="toolbar" aria-label={t('editor.formatting')}>
        {([
          ['bold', '**', <Icon key="b" name="bold" />], ['italic', '*', <Icon key="i" name="italic" />],
          ['strike', '~~', <Icon key="s" name="strike" />],
        ] as const).map(([label, marker, face]) => <button key={label} type="button" aria-label={t(`editor.${label}`)} title={t(`editor.${label}`)}
          onMouseDown={(event) => event.preventDefault()} onClick={() => { if (view.current) { toggleWrap(marker)(view.current); view.current.focus(); } }}>{face}</button>)}
        {variant !== 'title' && ([
          ['h1', '# ', <Icon name="heading1" />], ['h2', '## ', <Icon name="heading2" />], ['quote', '> ', <Icon name="quote" />],
        ] as const).map(([label, prefix, face]) => <button key={label} type="button" aria-label={t(`editor.${label}`)} title={t(`editor.${label}`)}
          onMouseDown={(event) => event.preventDefault()} onClick={() => { if (view.current) { toggleLines(view.current, prefix); view.current.focus(); } }}>{face}</button>)}
        <button type="button" aria-label={t('editor.code')} title={t('editor.code')} onMouseDown={(event) => event.preventDefault()} onClick={() => { if (view.current) { toggleWrap('`')(view.current); view.current.focus(); } }}><Icon name="code" /></button>
        {variant !== 'title' && <><button type="button" aria-label={t('editor.bullets')} title={t('editor.bullets')} onMouseDown={(event) => event.preventDefault()} onClick={() => { if (view.current) { toggleLines(view.current, '- '); view.current.focus(); } }}><Icon name="list" /></button>
        <button type="button" aria-label={t('editor.numbered')} title={t('editor.numbered')} onMouseDown={(event) => event.preventDefault()} onClick={() => { if (view.current) { toggleLines(view.current, '1. '); view.current.focus(); } }}><Icon name="list-ordered" /></button>
        <button type="button" aria-label={t('editor.checklist')} title={t('editor.checklist')} onMouseDown={(event) => event.preventDefault()} onClick={() => { if (view.current) { toggleLines(view.current, '- [ ] '); view.current.focus(); } }}><Icon name="tasks" /></button></>}
        <button type="button" className="md-link-button" title={t('editor.linkHint')} onMouseDown={(event) => event.preventDefault()} onClick={openLink}><Icon name="link" /> {t('editor.link')}</button>
      </div>, document.body)}
    {linkOpen && <MarkdownLinkDialog text={linkText} url={linkUrl} onText={setLinkText} onUrl={setLinkUrl} onClose={closeLink} onApply={applyLink} returnFocusTo={() => view.current?.contentDOM ?? null} />}
  </div>;
}
