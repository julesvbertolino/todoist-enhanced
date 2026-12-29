import { useInputFormatting } from './InputFormatting';
import {
  createElement, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState,
  type ChangeEvent, type ClipboardEvent, type KeyboardEvent, type MouseEvent, type MutableRefObject,
  type SyntheticEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { markerStyle } from '@/domain/colors';
import {
  carryRanges, parseShorthand, trailingEstimate, type HighlightKind, type TextRange,
} from '@/domain/shorthand';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import type { Snapshot } from '@/domain/types';
import { PersonAvatar } from './PersonAvatar';
import { bySectionOrder } from '@/domain/orderKey';
import { splitPastedList } from '@/domain/pastedList';
import { linkSelection } from '@/domain/editorInput';
import { isLinkUrl } from '@/domain/markdown';
import { inlineSpans } from '@/domain/inlineMarks';
const MarkdownEditor = lazy(() => import('./MarkdownEditor').then((module) => ({ default: module.MarkdownEditor })));

/** Whether the text holds a finished `[label](address)`, as opposed to a bare address. */
const hasWrittenLink = (text: string): boolean =>
  inlineSpans(text).some((span) => span.kind === 'link' && span.open[1] > span.open[0]);

/** A name with its spaces, case and accents set aside, as the parser reads it. */
const squash = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '');

/** The `@tag` or `#project` the caret is currently inside, if any. */
function tokenAtCaret(
  value: string, caret: number,
  withPeople = false,
): { sigil: '@' | '#' | '+'; query: string; start: number } | null {
  const before = value.slice(0, caret);
  /* A project's name can hold any character but a space (#102); a tag's
     keeps to letters, digits, emoji, `_` and `-`, as the parser reads it. */
  const match = before.match(/(^|\s)(#)(\S*)$/u)
    ?? (withPeople ? before.match(/(^|\s)(\+)([\p{L}\p{N}_.-]*)$/u) : null)
    ?? before.match(/(^|\s)(@)((?:[\p{L}\p{N}\p{Extended_Pictographic}_/-]|\u200d|\ufe0f)*)$/u);
  if (!match) return null;
  return {
    sigil: match[2] as '@' | '#' | '+',
    query: match[3].toLowerCase(),
    start: caret - match[3].length - 1,
  };
}

/**
 * Where a character of the name sits on screen, read from the mirror behind the
 * field (it holds the same text at the same place, scrolled with it).
 */
function caretRect(mirror: HTMLElement | null, offset: number): { left: number; top: number; bottom: number } | null {
  if (!mirror || offset < 0) return null;
  const walker = document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
  let left = offset;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (left <= length) {
      const range = document.createRange();
      range.setStart(node, left);
      range.setEnd(node, Math.min(length, left + 1));
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return null;
      return { left: rect.left, top: rect.top, bottom: rect.bottom };
    }
    left -= length;
  }
  return null;
}

interface TaskNameFieldProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  placeholder: string;
  ariaLabel: string;
  snapshot: Snapshot;
  naturalDates: boolean;
  /**
   * A field that wraps rather than scrolling, for the task panel's title.
   *
   * The mirror follows: both layers wrap at the same width with the same
   * metrics, so a mark stays on its word however many lines the title takes.
   */
  multiline?: boolean;
  /** The class the field itself carries, so a caller can keep its own look. */
  fieldClassName?: string;
  /** Called when the field loses the caret, for a title that saves on blur. */
  onBlur?: () => void;
  onFocus?: () => void;
  /** Escape, when no list is open: for a field whose edit can be abandoned. */
  onCancel?: () => void;
  richInitially?: boolean;
  /** The field's own element, for a caller that has to focus or release it. */
  fieldRef?: MutableRefObject<(HTMLTextAreaElement | HTMLInputElement) | null>;
  /**
   * A list was pasted: two or more lines, one task each (#152).
   *
   * Given, the paste is taken over instead of landing in the field, and the
   * caller gets the titles and a way to put the text back as an ordinary
   * paste, for when the list is turned down. Left out, every paste is the
   * field's own, which is what the task panel's title wants.
   */
  onPasteList?: (lines: string[], keepAsText: () => void) => void;
  /**
   * A subtask's field: the only thing it reads is the estimate that ends the
   * line (#163), and that is the only thing it marks. No `@` or `#` lists, no
   * dates, nothing to turn down, because a subtask is created with a title
   * and, at most, an estimate.
   */
  estimateOnly?: boolean;
  /**
   * Who a task can be given to, for `+name`: asked with the project the name
   * has settled on. Left out, `+` is an ordinary character and opens nothing.
   */
  peopleOf?: (projectId: string | null) => Array<{ id: string; name: string }>;
  /** Whether the field takes the caret when it appears. Defaults to the single-line field doing so. */
  autoFocus?: boolean;
  /** The readings turned down so far, as positions in `value`. */
  refusals: TextRange[];
  /**
   * The refusals after a gesture or an edit. `refused` is set when this call
   * is a new refusal, so the caller can put back the field that reading had
   * filled in; `restored` when one is taken back.
   */
  onRefusals: (
    next: TextRange[],
    change?:
      | { kind: 'refused'; range: TextRange; reading: HighlightKind }
      | { kind: 'restored'; range: TextRange },
  ) => void;
}

/**
 * The composer's name field.
 *
 * What the parser will take out of the name is marked inside the name while it
 * is typed, the way Todoist does it. An `<input>` cannot hold markup, so a
 * mirror of the same text sits behind it: transparent letters, coloured
 * rounded backgrounds. The real text stays in the real input, so selection,
 * the caret and every input method keep working.
 *
 * Typing `@` or `#` opens the matching list, because the alternative is
 * remembering the names of your own projects.
 */
export function TaskNameField({
  value, onChange, onSubmit, placeholder, ariaLabel, snapshot, naturalDates,
  refusals, onRefusals, multiline = false, fieldClassName, onBlur, onFocus, onCancel, richInitially = false, fieldRef, onPasteList,
  estimateOnly = false, autoFocus, peopleOf,
}: TaskNameFieldProps) {
  const { t, locale } = useT();
  const createLabel = useStore((s) => s.createLabel);
  const dateFormat = useStore((s) => s.prefs.dateFormat);
  const inputRef = useRef<(HTMLInputElement & HTMLTextAreaElement) | null>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const [richComposer, setRichComposer] = useState(richInitially || (!multiline && inlineSpans(value).length > 0));
  const [richBefore, setRichBefore] = useState<string | null>(null);
  const richHost = useRef<HTMLDivElement>(null);
  const [richRequest, setRichRequest] = useState<{ at: number; revision: number } | null>(null);
  const [richSelection, setRichSelection] = useState<{ from: number; to: number } | null>(null);
  const formatting = useInputFormatting(inputRef, value, (next, selection) => {
    const carried = carryRanges(refusals, value, next);
    if (carried.length !== refusals.length || carried.some((range, at) => range.start !== refusals[at].start)) onRefusals(carried);
    if (inlineSpans(next).length > 0) {
      setRichBefore(value);
      setRichSelection(selection ?? null);
      setRichComposer(true);
    }
    onChange(next);
  });
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(0);

  /* A link that has just been finished, typed or pasted, is shown by its label
     alone: the plain field cannot hide characters, so the title editor takes over. */
  const before = useRef(value);
  const composing = useRef(false);
  useEffect(() => {
    const previous = before.current;
    before.current = value;
    const field = inputRef.current;
    if (richComposer || composing.current || !field || document.activeElement !== field) return;
    if (!hasWrittenLink(value) || hasWrittenLink(previous)) return;
    // Read after the paste handlers have put the caret where it belongs.
    requestAnimationFrame(() => {
      const at = field.selectionStart ?? value.length;
      setRichBefore(previous);
      setRichSelection({ from: at, to: field.selectionEnd ?? at });
      setRichComposer(true);
    });
  }, [value, richComposer]);

  const read = parseShorthand(value, snapshot, naturalDates, refusals, dateFormat, peopleOf, undefined, locale);
  const tail = estimateOnly ? trailingEstimate(value) : null;
  const ranges = estimateOnly
    ? (tail ? [{ start: tail.start, end: tail.end, kind: 'duration' as const }] : [])
    : read.ranges;
  /* The word whose list Escape put away: it stays away until the text changes,
     however often the caret is read again. */
  const [dismissed, setDismissed] = useState<{ value: string; start: number } | null>(null);
  const found = estimateOnly ? null : tokenAtCaret(value, caret, !!peopleOf);
  const token = found && dismissed && dismissed.value === value && dismissed.start === found.start ? null : found;

  /**
   * The refusals that are still refusing something.
   *
   * A refusal only earns its dotted line if taking it back would put a mark
   * exactly where it sits: after enough editing around it, the parser may have
   * nothing to say about those words any more, and an underline offering to
   * restore a reading that no longer exists is a lie. Re-reading the name once
   * per refusal is cheap — there are never more than a few, and the name is one
   * line long.
   */
  const live = refusals.filter((refusal) => {
    const without = refusals.filter((other) => other !== refusal);
    return parseShorthand(value, snapshot, naturalDates, without, dateFormat, peopleOf, undefined, locale).ranges.some(
      (mark) => mark.start === refusal.start && mark.end === refusal.end,
    );
  });

  /** Turns a reading down, and tells the caller which field it had filled. */
  const refuse = (mark: { start: number; end: number; kind: HighlightKind }) => {
    onRefusals(
      [...refusals, { start: mark.start, end: mark.end }],
      { kind: 'refused', range: { start: mark.start, end: mark.end }, reading: mark.kind },
    );
  };

  /** Takes a refusal back, so the words are read again. */
  const restore = (range: TextRange) => {
    onRefusals(
      refusals.filter((other) => other !== range),
      { kind: 'restored', range },
    );
  };

  const options = (() => {
    if (!token) return [];
    if (token.sigil === '#') {
      const projects = Object.values(snapshot.projects)
        .filter((p) => !p.is_archived && !p.is_deleted && !p.is_folder);
      const sectionsOf = (projectId: string) => Object.values(snapshot.sections)
        .filter((s) => s.project_id === projectId && !s.is_archived && !s.is_deleted)
        .sort(bySectionOrder);

      const slash = token.query.indexOf('/');
      const head = slash < 0 ? token.query : token.query.slice(0, slash);
      const tail = slash < 0 ? null : token.query.slice(slash + 1);

      /* Past the slash the question has changed: the project is settled and
         the list is its sections, narrowing on what follows. */
      if (tail !== null) {
        const owner = projects.find((p) => squash(p.name) === squash(head));
        if (!owner) return [];
        return sectionsOf(owner.id)
          .filter((s) => squash(s.name).includes(squash(tail)))
          .slice(0, 6)
          .map((s) => ({
            id: s.id,
            name: `${owner.name}/${s.name}`,
            label: s.name,
            hint: owner.name,
            color: owner.color,
            sigil: '#' as const,
            isNew: false,
          }));
      }

      const sectionOption = (p: { id: string; name: string; color: string }) =>
        (s: { id: string; name: string }) => ({
          id: s.id,
          name: `${p.name}/${s.name}`,
          label: s.name,
          hint: p.name,
          color: p.color,
          sigil: '#' as const,
          isNew: false,
        });

      const matching = projects.filter((p) => squash(p.name).includes(squash(head)));
      const matched = new Set(matching.map((p) => p.id));

      /* A project brings its sections with it, whether or not their names have
         anything to do with what was typed: the point of naming the project is
         to be shown where inside it the task could go. Each project is followed
         by its own, so the list reads as the tree it is. */
      const withSections = matching.flatMap((p) => [
        {
          id: p.id,
          name: p.name,
          label: p.name,
          hint: undefined as string | undefined,
          color: p.color,
          sigil: '#' as const,
          isNew: false,
        },
        /* Each project brings its sections from the first keystroke, as in
           Todoist: the list is the tree of places a task can go, and it
           scrolls rather than hiding the sections until a name is typed. */
        ...sectionsOf(p.id).map(sectionOption(p)).map((option) => ({ ...option, nested: true })),
      ]);

      /* And a section whose own name matches, in a project whose name does
         not: "relire" should find it without naming the project first. */
      const elsewhere = head === '' ? [] : projects
        .filter((p) => !matched.has(p.id))
        .flatMap((p) => sectionsOf(p.id)
          .filter((s) => squash(s.name).includes(squash(head)))
          .map(sectionOption(p)));

      return [...withSections, ...elsewhere].slice(0, 60);
    }
    if (token.sigil === '+') {
      const everyone = peopleOf ? peopleOf(read.projectId) : [];
      return everyone
        .filter((person) => squash(person.name).includes(squash(token.query)))
        .slice(0, 8)
        .map((person) => ({
          id: person.id,
          /* The first name when it says who, the whole name run together
             when two people share it. */
          name: everyone.filter((o) => squash(o.name.split(/\s+/)[0]) === squash(person.name.split(/\s+/)[0])).length > 1
            ? person.name.replace(/\s+/g, '') : person.name.split(/\s+/)[0],
          label: person.name,
          hint: undefined as string | undefined,
          color: 'charcoal',
          sigil: '+' as const,
          isNew: false,
          personId: person.id as string | undefined,
        }));
    }
    const known = Object.values(snapshot.labels)
      .filter((l) => !l.is_deleted && !l.name.startsWith('est-'))
      .filter((l) => l.name.toLowerCase().includes(token.query))
      .slice(0, 6)
      .map((l) => ({
        id: l.id,
        name: l.name,
        label: l.name,
        hint: undefined as string | undefined,
        color: l.color,
        sigil: '@' as const,
        isNew: false,
      }));

    /* A tag you have not made yet is the common case when you are typing one:
       the list offers to make it rather than silently matching nothing. */
    const exact = Object.values(snapshot.labels).some(
      (l) => !l.is_deleted && l.name.toLowerCase() === token.query,
    );
    if (token.query && !exact) {
      known.push({
        id: '__new__',
        name: token.query,
        label: token.query,
        hint: undefined,
        color: 'charcoal',
        sigil: '@' as const,
        isNew: true,
      });
    }
    return known;
  })();

  useEffect(() => { setPick(0); }, [value, caret]);

  /* The list lives in a portal, so no sheet's overflow can cut it (#24). It
     opens under the word being typed and flips above it when the window has
     no room below, the way the date picker does. */
  const listRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top?: number; bottom?: number; left: number; maxHeight: number } | null>(null);
  const showList = options.length > 0;
  const tokenStart = token?.start ?? -1;
  useLayoutEffect(() => {
    if (!showList) { setPlace(null); return; }
    const measure = () => {
      const field = inputRef.current;
      const rich = richHost.current?.querySelector<HTMLElement>('.cm-content');
      if (!field && !rich) return;
      const box = (field ?? rich!).getBoundingClientRect();
      const at = caretRect(mirrorRef.current, tokenStart) ?? { left: box.left, top: box.top, bottom: box.top + 22 };
      const room = 340;
      const below = window.innerHeight - at.bottom - 12;
      const above = at.top - 12;
      const left = Math.max(8, Math.min(at.left - 10, window.innerWidth - 300));
      setPlace(below >= Math.min(room, 200) || below >= above
        ? { top: at.bottom + 6, left, maxHeight: Math.min(room, below) }
        : { bottom: window.innerHeight - at.top + 6, left, maxHeight: Math.min(room, above) });
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [showList, tokenStart, value]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [pick, place]);

  // The mirror must follow the input's own scroll, or the marks drift off the
  // text as soon as the name is longer than the field.
  useLayoutEffect(() => {
    const input = inputRef.current;
    const mirror = mirrorRef.current;
    if (!input || !mirror) return;
    const sync = () => { mirror.scrollLeft = input.scrollLeft; };
    sync();
    input.addEventListener('scroll', sync);
    return () => input.removeEventListener('scroll', sync);
  }, [multiline]);

  /* A wrapping field is given its text here rather than through React's
     `value`: React also rewrites a textarea's text node on every change, and
     on a long list that one change restyles thousands of rows behind the
     field, about 25 ms a letter (#366). Written only when it differs, as React
     does, so the caret and the undo history stay where they are. */
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (multiline && el && el.value !== value) el.value = value;
  });

  /* A wrapping field is exactly as tall as its text, so the mirror behind it —
     which is the height of the box — cannot end up a line short. */
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!multiline || !el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [multiline, value]);

  const choose = (name: string, isNew = false) => {
    if (!token) return;
    // Made before it is inserted, so the tag it names exists by the time the
    // task carrying it is saved.
    if (isNew) void createLabel(name);
    const needsQuotes = /\s/.test(name);
    const inserted = `${token.sigil}${needsQuotes ? name.replace(/\s+/g, '') : name} `;
    const next = value.slice(0, token.start) + inserted + value.slice(caret);
    onChange(next);
    const position = token.start + inserted.length;
    requestAnimationFrame(() => {
      if (richComposer) setRichRequest((previous) => ({ at: position, revision: (previous?.revision ?? 0) + 1 }));
      else { inputRef.current?.focus(); inputRef.current?.setSelectionRange(position, position); }
      setCaret(position);
    });
  };

  /**
   * Everything the mirror draws, plus the refusals it does not.
   *
   * A refused run is drawn as what it now is: ordinary text, with nothing
   * under it and nothing behind it. It still has to be in this list, because
   * clicking it is what brings the reading back.
   */
  const spans: Array<
    TextRange & { kind?: HighlightKind; tone?: string; refused?: TextRange }
  > = [
    ...ranges.map((range) => ({
      start: range.start, end: range.end, kind: range.kind, tone: range.tone,
    })),
    ...live
      .filter((r) => !ranges.some((mark) => r.start < mark.end && r.end > mark.start))
      .map((r) => ({ start: r.start, end: r.end, refused: r })),
  ].sort((a, b) => a.start - b.start);

  const pieces: Array<{
    text: string; kind?: HighlightKind; tone?: string; refused?: boolean;
  }> = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor) pieces.push({ text: value.slice(cursor, span.start) });
    pieces.push({
      text: value.slice(span.start, span.end),
      kind: span.kind,
      tone: span.tone,
      refused: span.refused !== undefined,
    });
    cursor = span.end;
  }
  if (cursor < value.length) pieces.push({ text: value.slice(cursor) });

  /* Which marks face another mark across a single space (#112). A mark's tint
     reaches a little past its word on each side, for room around the letters;
     towards a neighbouring mark it reaches less, so the two stay apart. */
  const isMark = (at: number) => !!pieces[at]?.kind && !pieces[at]?.refused;
  const isGap = (at: number) => !!pieces[at] && !pieces[at].kind && /^\s{1,2}$/.test(pieces[at].text);
  const joins = pieces.map((_, at) => ({
    left: isMark(at) && isGap(at - 1) && isMark(at - 2),
    right: isMark(at) && isGap(at + 1) && isMark(at + 2),
  }));

  /* With a link in the name, the mirror draws the letters (the field's own are
     made see-through, same metrics) so the Markdown around the label can be
     drawn faint: `[Daily review](https://…)` reads as an underlined label. */
  const hasLink = pieces.some((piece) => piece.kind === 'link' && !piece.refused);

  const track = (el: HTMLInputElement) => setCaret(el.selectionStart ?? el.value.length);

  /**
   * A click inside a marked word turns the reading off, and a click inside a
   * refused one turns it back on.
   *
   * Strictly inside: a click landing exactly at either edge is somebody
   * putting the caret beside the word, not somebody aiming at it.
   */
  const clicked = (at: number) => {
    if (estimateOnly) return;
    const span = spans.find((s) => at > s.start && at < s.end);
    // A link is shown, not read — there is nothing here for a click to turn
    // down and hand back to plain text; it is plain text already.
    if (!span || span.kind === 'link') return;
    if (span.refused) restore(span.refused);
    else if (span.kind) refuse({ start: span.start, end: span.end, kind: span.kind });
  };

  const namePicker = showList && place && token && createPortal(
        <div
          className="popover namepicker floating"
          role="listbox"
          ref={listRef}
          style={{ top: place.top, bottom: place.bottom, left: place.left, maxHeight: place.maxHeight }}
          /* A press in the list must not take the focus from the field. */
          onMouseDown={(e) => e.preventDefault()}
        >
          {/* The search is the text after the sigil: shown here, so the list
              says what it is filtering on and that typing narrows it. */}
          <div className="namepicker-search" aria-hidden="true">
            <Icon name="search" size="sm" />
            {token.query
              ? <span className="namepicker-query">{token.sigil}{token.query}</span>
              : <span className="namepicker-placeholder">{t(token.sigil === '#' ? 'composer.searchProjects' : token.sigil === '+' ? 'composer.searchPeople' : 'composer.searchTags')}</span>}
          </div>
          {options.map((option, index) => (
            <button
              key={option.id}
              role="option"
              aria-selected={index === pick}
              className={'nested' in option && option.nested ? 'namepicker-section' : undefined}
              onMouseDown={(e) => { e.preventDefault(); choose(option.name, option.isNew); }}
              onMouseEnter={() => setPick(index)}
            >
              {'personId' in option && option.personId
                ? <PersonAvatar id={option.personId} decorative />
                : option.hint
                ? <Icon name="section" size="sm" className="taglabel" style={markerStyle(option.color, false)} />
                : option.sigil === '#'
                  ? <span className="hash" style={markerStyle(option.color)}>#</span>
                  : <Icon name={option.isNew ? 'plus' : 'tag'} size="sm" className="taglabel" style={markerStyle(option.color, false)} />}
              <span className="namepicker-label">{option.label}</span>
              {option.hint && !('nested' in option && option.nested) && <small className="namepicker-new">{option.hint}</small>}
              {option.isNew && <small className="namepicker-new">{t('labels.createNew')}</small>}
            </button>
          ))}
        </div>,
        document.body,
      );

  if (richComposer) return <div ref={richHost} className={`namefield${multiline ? ' multiline' : ''} rich-composer-name`}>
    <Suspense fallback={null}>
    <MarkdownEditor variant="title" value={value} initialHistoryValue={richBefore} initialSelection={richSelection} onChange={(next) => {
      const carried = carryRanges(refusals, value, next);
      if (carried.length !== refusals.length || carried.some((range, at) => range.start !== refusals[at].start)) onRefusals(carried);
      onChange(next);
    }} onCommit={() => { setRichComposer(false); onSubmit(); }} onCancel={onCancel ? () => { setRichComposer(false); onCancel(); } : undefined} commitOnBlur={false} onTitleBlur={onBlur} onTitlePasteList={onPasteList} onTitleCaret={setCaret} titleSelectionRequest={richRequest} titleMarks={spans} onTitleClick={clicked} onTitleKeyDown={(event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') return false;
      if (event.key === 'Backspace' && !estimateOnly) {
        const mark = ranges.find((range) => range.end === caret);
        if (mark && window.getSelection()?.isCollapsed) { event.preventDefault(); refuse(mark); return true; }
      }
      if (!options.length) return false;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setPick((current) => (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length); return true; }
      if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); choose(options[pick].name, options[pick].isNew); return true; }
      if (event.key === 'Escape' && token) { event.preventDefault(); event.stopPropagation(); setDismissed({ value, start: token.start }); return true; }
      return false;
    }}
      autoFocus={richBefore !== null || (autoFocus ?? !multiline)} placeholder={placeholder} ariaLabel={ariaLabel} />
    </Suspense>
    {namePicker}
  </div>;

  return (
    <div className={`namefield${multiline ? ' multiline' : ''}${hasLink ? ' has-link' : ''}`}>
      <div className="namemirror" ref={mirrorRef} aria-hidden="true">
        {pieces.map((piece, index) =>
          piece.kind && !piece.refused
            ? (
              <mark
                className={`nmark ${piece.kind}${joins[index].left ? ' join-left' : ''}${joins[index].right ? ' join-right' : ''}`}
                key={index}
                /* The thing's own colour, when it has one: a project's, a
                   tag's, the priority's. A guess made from prose has none and
                   falls through to the accent the stylesheet gives it. */
                style={piece.tone ? ({ '--mark': piece.tone } as React.CSSProperties) : undefined}
              >
                {piece.kind === 'link' ? linkParts(piece.text) : piece.text}
              </mark>
            )
            : <span key={index}>{piece.text}</span>,
        )}
        {/* A trailing space has no width of its own and would let the last mark
            sit flush against the field's edge. */}
        <span>{'\u200b'}</span>
      </div>

      {formatting.toolbar}
      {createElement(multiline ? 'textarea' : 'input', {
        ref: (node: HTMLInputElement & HTMLTextAreaElement) => {
          inputRef.current = node;
          if (fieldRef) fieldRef.current = node;
        },
        className: fieldClassName ?? 'composer-name',
        placeholder,
        'aria-label': ariaLabel,
        autoFocus: autoFocus ?? !multiline,
        rows: multiline ? 1 : undefined,
        onBlur: (event: React.FocusEvent<HTMLInputElement>) => { if (!formatting.linking.current && !formatting.ownsFocus(event.relatedTarget)) onBlur?.(); },
        onFocus,
        value: multiline ? undefined : value,
        onPaste: (e: ClipboardEvent<HTMLInputElement>) => {
          const field = e.currentTarget;
          const text = e.clipboardData.getData('text/plain');
          const html = e.clipboardData.getData('text/html');
          if (html && !/\[[^\]]+\]\([^)]+\)/.test(text)) {
            const doc = new DOMParser().parseFromString(html, 'text/html');
            let cursor = 0;
            let result = '';
            for (const anchor of doc.querySelectorAll('a[href]')) {
              const label = anchor.textContent ?? '';
              const href = anchor.getAttribute('href') ?? '';
              const at = label ? text.indexOf(label, cursor) : -1;
              if (at < 0 || !isLinkUrl(href)) continue;
              result += text.slice(cursor, at) + `[${label.replace(/\[/g, '\\[').replace(/\]/g, '\\]')}](${href.replace(/\)/g, '%29')})`;
              cursor = at + label.length;
            }
            if (cursor) {
              const pasted = (result + text.slice(cursor)).replace(/\r?\n/g, ' ');
              const from = field.selectionStart ?? 0;
              const to = field.selectionEnd ?? from;
              e.preventDefault();
              onChange(value.slice(0, from) + pasted + value.slice(to));
              requestAnimationFrame(() => field.setSelectionRange(from + pasted.length, from + pasted.length));
              return;
            }
          }
          const link = linkSelection(value, field.selectionStart ?? 0, field.selectionEnd ?? 0, text);
          if (link) {
            e.preventDefault();
            onChange(link.value);
            requestAnimationFrame(() => field.setSelectionRange(link.caret, link.caret));
            return;
          }
          if (!onPasteList) return;
          const lines = splitPastedList(text);
          if (!lines) return;
          e.preventDefault();
          const from = field.selectionStart ?? value.length;
          const to = field.selectionEnd ?? from;
          onPasteList(lines, () => {
            // What the field would have done itself: the lines run together.
            const flat = text.split(/\r\n|\r|\n/).map((line) => line.trim()).filter(Boolean).join(' ');
            onChange(value.slice(0, from) + flat + value.slice(to));
          });
        },
        onChange: (e: ChangeEvent<HTMLInputElement>) => {
          /* The refusals are positions in the text being edited, so they move
             with it before anything is read from it again. */
          const next = e.target.value;
          const carried = carryRanges(refusals, value, next);
          if (carried.length !== refusals.length
            || carried.some((r, at) => r.start !== refusals[at].start)) {
            onRefusals(carried);
          }
          onChange(next);
          track(e.target);
        },
        onSelect: (e: SyntheticEvent<HTMLInputElement>) => track(e.currentTarget),
        onCompositionStart: () => { composing.current = true; },
        onCompositionEnd: () => { composing.current = false; },
        onClick: (e: MouseEvent<HTMLInputElement>) => {
          track(e.currentTarget);
          clicked(e.currentTarget.selectionStart ?? 0);
        },
        /* Escape put the list away on key down; reading the caret again as the key
        comes back up would open it straight after. */
        onKeyUp: (e: KeyboardEvent<HTMLInputElement>) => { if (e.key !== 'Escape') track(e.currentTarget); },
        onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
          if (formatting.keydown(e)) return;
          /* Cmd+Enter is the sheet's, not the field's: it saves the whole
             thing. Answering it here as well as there submitted the task
             twice — two handlers for one keystroke, and the task arrived in
             Todoist in duplicate. */
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') return;

          if (options.length > 0) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setPick((p) => (p + 1) % options.length);
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setPick((p) => (p - 1 + options.length) % options.length);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              choose(options[pick].name, options[pick].isNew);
              return;
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              if (token) setDismissed({ value, start: token.start });
              return;
            }
          }
          /* Backspace against a mark takes the reading off rather than the
             letter: the word was typed on purpose, it is the app's reading of
             it that was not wanted. A second Backspace deletes, as usual,
             because by then there is no reading left to refuse. */
          if (e.key === 'Backspace') {
            const input = e.currentTarget;
            const at = input.selectionStart ?? 0;
            if (at === input.selectionEnd) {
              const mark = estimateOnly ? undefined : ranges.find((range) => range.end === at);
              if (mark) {
                e.preventDefault();
                refuse(mark);
                return;
              }
            }
          }

          if (e.key === 'Escape' && onCancel) {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
            return;
          }

          if (e.key === 'Enter') {
            e.preventDefault();
            onSubmit();
          }
        },
      })}

      {namePicker}
    </div>
  );
}

/** `[label](address)` as the label with the brackets and the address set apart, so CSS can quieten them. */
function linkParts(text: string) {
  const bracketed = /^\[([^\]]*)\](\([^)]*\))$/.exec(text);
  if (!bracketed) return text;
  return (
    <>
      <span className="nsyntax">[</span>
      <span className="nlabel">{bracketed[1]}</span>
      <span className="nsyntax">]{bracketed[2]}</span>
    </>
  );
}
