import { repeatDescription } from '@/domain/repeatDescription';
import { useDismissiblePopover } from '@/hooks/useDismissiblePopover';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { differenceInCalendarDays, endOfMonth, parseISO } from 'date-fns';
import { toneOfDay } from '@/domain/dates';
import { Icon, type IconName } from './Icon';
import { useT } from '@/hooks/useT';
import { useStore } from '@/store/store';
import type { Reminder } from '@/domain/types';
import { DatePicker, dayAndTime, parse, type DateShortcut, type RecurrenceReading } from './DatePicker';
import type { DurationControl } from './DatePickerPanels';
import { firstDayOfRule } from '@/domain/repeatRule';
import { canStoreDurations } from '@/domain/estimates';

interface DateFieldProps {
  compactEmpty?: boolean;
  reminderTaskId?: string;
  reminderDrafts?: Reminder[];
  onReminderDraftsChange?: (reminders: Reminder[]) => void;
  /** An API date string, or empty for no date. */
  value: string;
  /** `how.clearTime`: the time was taken off on purpose (see DatePicker). */
  onChange: (next: string, how?: { clearTime?: boolean }) => void;
  /** The accessible name, and what the field says when it is empty. */
  label: string;
  placeholder?: string;
  /**
   * The earliest and latest dates this field will take, as API date strings.
   *
   * Days outside them are drawn and greyed rather than hidden: a calendar that
   * silently omits the days you cannot choose gives no account of why, and the
   * whole point of showing a month is that you can see where the edge is.
   */
  min?: string;
  max?: string;
  /**
   * Whether the field can be emptied. A field standing for one end of a range
   * cannot: a range with no start is not a range.
   */
  clearable?: boolean;
  /** The quick choices, when the field's context has its own (see DatePicker). */
  shortcuts?: DateShortcut[];
  /** This date is a Todoist Pro/Business deadline. */
  premiumDeadline?: boolean;
  /** Placement of the upgrade link for aggregate campaign reporting. */
  upgradeSource?: string;
  /** A field, or a chip in the composer's planning line (#113). */
  variant?: 'field' | 'chip';
  /** The glyph beside the value: a calendar, or the deadline's flag. */
  icon?: IconName;
  /**
   * Whether the field takes a time of day as well as a day (#143). A task's
   * date does; a deadline and the ends of a period do not.
   */
  withTime?: boolean;
  /**
   * The rule the date repeats by, and what setting or stopping one does
   * (#202). With `onRecurrence`, the picker has Repeat at its foot, and the
   * field shows the day with the repeat mark, the rule as its tooltip.
   */
  recurrence?: { string: string; lang: string; first?: string } | null;
  onRecurrence?: (rule: RecurrenceReading) => void;
  onClearRecurrence?: () => void;
  showRecurrenceClear?: boolean;
  /** The task's duration, offered on its own line at the picker's foot. */
  duration?: DurationControl;
  /** Skips the occurrence the date is on, with the day it lands on said quietly (#352). */
  skip?: { onSkip: () => void; hint?: string; label: string; title?: string };
}

/**
 * A date as a field: its value on a button, the one date picker under it.
 *
 * `<input type="date">` is a different product every place it renders: a grey
 * three-part field on one platform, a full-bleed wheel on another, and on the
 * Mac a calendar drawn in the system's own type in the middle of a dialog this
 * app drew. This is the app's own picker (DatePicker), the same one the row
 * menu and the bulk bar show (#110), opened from a field.
 */
export function DateField({
  compactEmpty, value, onChange, label, placeholder, min, max, clearable = true, shortcuts,
  variant = 'field', icon = 'calendar', withTime = false, premiumDeadline = false, upgradeSource = 'deadline-picker',
  recurrence = null, onRecurrence, onClearRecurrence, showRecurrenceClear = true, duration, skip, reminderTaskId, reminderDrafts, onReminderDraftsChange,
}: DateFieldProps) {
  const chip = variant === 'chip';
  const { t, locale } = useT();
  const dateFormat = useStore((s) => s.prefs.dateFormat);
  const user = useStore((s) => s.snapshot.user);
  const demo = useStore((s) => s.demo);
  const locked = premiumDeadline && !value && !demo && !canStoreDurations(user);
  const hour12 = useStore((s) => s.prefs.hour12);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top?: number; bottom?: number; left: number; maxHeight: number } | null>(null);
  /** Chosen once, when the picker opens: typing grows it, and it must not hop to the other side of the field. */
  const side = useRef<'below' | 'above' | null>(null);
  /** A field's picker is as wide as the field; a chip's keeps its own width. */
  const [fitWidth, setFitWidth] = useState<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const selected = parse(value);
  /* A date that repeats says the day it is on, with the repeat mark, as
     Todoist does ("↻ Today"); the rule's words are its tooltip (#202). A task
     already has that day; a rule in the composer has it when it is plain,
     and otherwise its words are the face. */
  const ruleFace = recurrence;
  const ruleDay = !ruleFace ? null : chip ? (ruleFace.first ?? firstDayOfRule(ruleFace.string, value || null)) : (value || null);

  /**
   * Closing hands the focus back to the field. After a choice it goes back
   * without the keyboard ring (#202): typing "friday" and pressing Enter is
   * choosing, and a ring left around the chip afterwards read as "still
   * open". Escape keeps the ring, since that is someone moving by keyboard.
   * The ring comes back on the next Tab, as `[data-pointer-focus]` does
   * everywhere else.
   */
  const close = (quiet = false) => {
    setOpen(false);
    const button = buttonRef.current;
    if (!button) return;
    button.focus();
    if (!quiet) return;
    button.setAttribute('data-pointer-focus', '');
    const clear = () => {
      button.removeAttribute('data-pointer-focus');
      button.removeEventListener('blur', clear);
      document.removeEventListener('keydown', onKey, true);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Tab') clear(); };
    button.addEventListener('blur', clear);
    document.addEventListener('keydown', onKey, true);
  };

  /* Placed against the button, and placed again whenever the picker changes
     size — its typed suggestions grow it while it is open. */
  useLayoutEffect(() => {
    if (!open) { setPosition(null); side.current = null; return; }
    const panel = panelRef.current;
    const place = () => {
      const button = buttonRef.current?.getBoundingClientRect();
      if (!button || !panel) return;
      if (!chip) setFitWidth(Math.max(224, Math.round(button.width)));
      const height = panel.offsetHeight;
      const width = panel.offsetWidth;
      const margin = 8;
      const room = {
        below: window.innerHeight - (button.bottom + 4) - margin,
        above: button.top - 4 - margin,
      };
      /* The side is kept for as long as the picker stays open. A picker that fits
         neither side takes the roomier one and scrolls inside it, rather than
         lying over the field it belongs to. */
      side.current ??= height <= room.below ? 'below' : height <= room.above ? 'above' : room.below >= room.above ? 'below' : 'above';
      const chosen = side.current;
      const maxHeight = Math.max(160, Math.floor(room[chosen]));
      const left = Math.min(
        Math.max(margin, button.left),
        Math.max(margin, window.innerWidth - width - margin),
      );
      const edge = chosen === 'below'
        ? { top: Math.round(button.bottom + 4) }
        : { bottom: Math.round(window.innerHeight - button.top + 4) };
      setPosition((was) => (was && was.left === left && was.maxHeight === maxHeight && was.top === edge.top && was.bottom === edge.bottom ? was : { ...edge, left, maxHeight }));
    };
    place();
    const observer = new ResizeObserver(place);
    if (panel) observer.observe(panel);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    /* The field itself can move while the picker is open — the composer is centred
       and changes height as the date is typed — and nothing else announces it. */
    let frame = requestAnimationFrame(function follow() { place(); frame = requestAnimationFrame(follow); });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, chip]);

  useDismissiblePopover(open, buttonRef, panelRef, () => setOpen(false));

  const panel = open && (
    <div
      className="popover datepanel"
      role="dialog"
      aria-label={label}
      ref={panelRef}
      style={{
        top: position ? position.top : -9999,
        bottom: position?.bottom,
        left: position?.left ?? -9999,
        maxHeight: position?.maxHeight,
        overflowY: 'auto',
        width: fitWidth ?? undefined,
        visibility: position ? undefined : 'hidden',
      }}
    >
      {locked ? <div className="deadline-pro-notice"><p>{t('deadline.proRequired')} <a href={`https://www.todoist.com/pricing?utm_source=todoist_enhanced&utm_medium=referral&utm_campaign=product&utm_content=${encodeURIComponent(upgradeSource)}`} target="_blank" rel="noopener noreferrer">{t('deadline.learnMore')}</a></p></div> : <DatePicker
        value={value}
        reminderTaskId={reminderTaskId}
        reminderDrafts={reminderDrafts}
        onReminderDraftsChange={onReminderDraftsChange}
        label={label}
        min={min}
        max={max}
        /* A quick choice that sets the field itself, like "Today" in the
           composer, never goes through onPick, so the panel would stay open
           behind it. A deadline closed because it has no choices of its own. */
        shortcuts={shortcuts?.map((choice) => ({
          ...choice,
          onSelect: () => { choice.onSelect(); close(true); },
        }))}
        withTime={withTime}
        onPick={(iso, how) => { onChange(iso, how); close(true); }}
        recurrence={recurrence}
        onRecurrence={onRecurrence && ((rule) => { onRecurrence(rule); close(true); })}
        onClearRecurrence={onClearRecurrence && (() => { onClearRecurrence(); close(true); })}
        duration={duration}
        /* Leaving from inside the panel hands the focus back to the field it
           opened from, rather than to the page once the panel is gone. */
        onEscape={() => close()}
        footer={(skip || (value && clearable)) ? (
          <>
            {skip && (
              <button
                type="button"
                className="opt"
                title={skip.title}
                onClick={() => { skip.onSkip(); close(true); }}
              >
                <span><Icon name="repeat" size="sm" /> {skip.label}</span>
                {skip.hint && <small>{skip.hint}</small>}
              </button>
            )}
            {value && clearable && (
              <button
                type="button"
                className="opt"
                onClick={() => { onChange(''); close(true); }}
              >
                <span><Icon name="close" size="sm" /> {t(premiumDeadline ? 'date.clearDeadline' : 'date.clear')}</span>
              </button>
            )}
          </>
        ) : undefined}
      />}
    </div>
  );

  /* The chip wears the colour the date will have on the task's row (#218); a
     deadline wears the deadline's own. */
  const tone = chip && icon === 'deadline' && value ? 'deadline' : chip && value && !ruleFace
    ? (() => {
      const day = parseISO(value.includes('T') ? value : `${value.slice(0, 10)}T00:00`);
      const late = value.includes('T') ? day < new Date() : differenceInCalendarDays(day, new Date()) < 0;
      return late ? 'late' : toneOfDay(day);
    })()
    : null;

  return (
    <span className={`datefield${chip ? ' inchips' : ''}`}>
      <button
        type="button"
        ref={buttonRef}
        className={`fselect-face${chip ? ' chipface' : ''}${chip && tone ? ` tinted tone-${tone}` : ''}${chip && ruleFace ? ' crepeat' : ''}${chip && !value && !ruleFace ? ' unset' : ''}${open ? ' open' : ''}${value || ruleFace ? '' : ' empty'}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ruleFace ? `${label}: ${repeatDescription(ruleFace.string, locale)}` : label}
        title={ruleFace?.string}
        data-tip-label={ruleFace ? repeatDescription(ruleFace.string, locale) : undefined}
        data-tip-above={ruleFace ? 'true' : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        {compactEmpty && !value && !ruleFace ? <Icon name="plus" size="sm" /> : <>
        <Icon name={ruleFace ? 'repeat' : icon} size="sm" />
        <span className="fselect-value">
          {/* A rule says when better than the one occurrence it is on. */}
          {ruleFace ? (ruleDay ? dayAndTime(withTime ? ruleDay : ruleDay.slice(0, 10), locale, dateFormat, hour12) : ruleFace.string) : null}
          {/* A date one day away has a name, and the name is what the reader
              wants: "17 sept. 2026" is a date you have to work out is
              tomorrow. Everything further off is written out in the order the
              settings ask for. */}
          {ruleFace ? null : selected
            ? dayAndTime(withTime ? value : value.slice(0, 10), locale, dateFormat, hour12)
            : (placeholder ?? label)}
        </span>
        {!chip && !compactEmpty && <Icon name="caret" size="sm" />}
        </>}
      </button>
      {compactEmpty && value && clearable && (
        <button type="button" className="property-clear" aria-label={t(premiumDeadline ? 'date.clearDeadline' : 'date.clear')}
          onClick={() => { onChange(''); close(true); }}>
          <Icon name="close" size="sm" />
        </button>
      )}
      {/* An optional adjacent clear control; the composer keeps this action inside the picker. */}
      {chip && showRecurrenceClear && recurrence && onClearRecurrence && (
        <button
          type="button"
          className="chipclear"
          aria-label={t('date.removeRepeat')}
          title={t('date.removeRepeat')}
          onClick={onClearRecurrence}
        >
          <Icon name="close" size="sm" />
        </button>
      )}
      {panel && createPortal(panel, document.body)}
    </span>
  );
}

/** Ends the month at its last day, for callers that need the bound. */
export const lastDayOf = (month: Date): Date => endOfMonth(month);
