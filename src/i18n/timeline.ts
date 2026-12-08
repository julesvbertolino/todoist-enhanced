/* The Timeline's own strings: they load with its chunk, not with the first screen. */
import type { Locale } from './index';

const strings = {
  en: {
    late: "{count} d late",
    resize: "Change the deadline",
    saved: "Dates updated",
    noSection: "No section",
    dragHint: "Drag a task onto a day to give it a date. Stretch a bar to set its deadline.",
    emptyTitle: "Nothing to place in time",
    emptyText: "Give tasks a date or a deadline and they appear here, from their date to their deadline.",
  },
  fr: {
    late: "{count} j de retard",
    resize: "Changer l’échéance",
    saved: "Dates mises à jour",
    noSection: "Sans section",
    dragHint: "Glissez une tâche sur un jour pour lui donner une date. Étirez une barre pour fixer son échéance.",
    emptyTitle: "Rien à placer dans le temps",
    emptyText: "Donnez une date ou une échéance à vos tâches : elles apparaissent ici, de leur date à leur échéance.",
  },
} satisfies Record<Locale, Record<string, string>>;

export type TimelineText = keyof typeof strings.en;

export function timelineText(locale: Locale, key: TimelineText, values?: Record<string, string | number>): string {
  const template = strings[locale]?.[key] ?? strings.en[key];
  return values ? template.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match)) : template;
}
