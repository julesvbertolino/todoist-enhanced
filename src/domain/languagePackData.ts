/**
 * The date words of Italian, Dutch and Brazilian Portuguese.
 *
 * One entry per language, read by the same functions. Every pattern is lower
 * case and without accents, as the text it is matched against is. Imported by
 * the language loader only, so the first screen does not pay for it.
 */
import { registerPacks, type LanguagePack } from './languagePacks';
import { readPackRecurrence } from './packRecurrence';

const it: LanguagePack = {
  months: ['gennaio|genn|gen', 'febbraio|febbr|feb', 'marzo|mar', 'aprile|apr', 'maggio|mag', 'giugno|giu',
    'luglio|lug', 'agosto|ago', 'settembre|sett|set', 'ottobre|ott', 'novembre|nov', 'dicembre|dic'],
  weekdays: ['\\bdomenica\\b', '\\blunedi\\b', '\\bmartedi\\b', '\\bmercoledi\\b', '\\bgiovedi\\b', '\\bvenerdi\\b', '\\bsabato\\b']
    .map((day) => `(?:prossim[oa] )?${day}(?: prossim[oa])?`),
  days: [
    [/\b(?:stasera|stanotte|stamattina|questa sera|questa notte|questa mattina|questo pomeriggio)\b/, 0],
    [/\boggi\b/, 0], [/\bdopo ?domani\b/, 2], [/\bdomani\b/, 1],
  ],
  nextWeek: /\b(?:la )?(?:prossima settimana|settimana prossima)\b/,
  relative: /\b(?:tra|fra|in)\s+(\d{1,3}|un|una)\s+(giorni|giorno|settimane|settimana|mesi|mese)\b/,
  weekUnit: /^settiman/,
  monthUnit: /^mes/,
  offset: /\b(?:tra|fra)\s+(\d{1,3}|un|una|due|tre|quattro|cinque|sei|dieci)\s*(ore|ora|h|minuti|minuto|min)\b/,
  hourUnit: /^(?:h|or)/,
  amounts: { un: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, dieci: 10 },
  weekend: /\b(?:questo |nel )(?:fine settimana|week ?-?end)\b/,
  nextWeekend: /\b(?:il )?(?:prossimo (?:fine settimana|week ?-?end)|(?:fine settimana|week ?-?end) prossimo)\b/,
  nextMonth: /\b(?:il )?(?:mese prossimo|prossimo mese)\b/,
  nextYear: /\b(?:l'|il )?(?:anno prossimo|prossimo anno)\b/,
  times: [/\b(?:alle ore|alle|ore)\s+(\d{1,2})(?:[:.](\d{2}))?\b/],
  dayParts: [
    [/\b(?:questo pomeriggio|pomeriggio)\b/, 14], [/\b(?:stamattina|mattina|mattino)\b/, 9],
    [/\b(?:stasera|sera|serata)\b/, 19], [/\bmezzogiorno\b/, 12], [/\b(?:stanotte|notte)\b/, 21],
  ],
  ofMonth: '',
  suggestions: ['oggi', 'domani', 'dopodomani', 'prossima settimana', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'],
  repeat: {
    every: '(?:ogni|tutti i|tutte le)', other: 'altr[oa]',
    hour: 'or[ae]', day: 'giorn[oi]', week: 'settiman[ae]', month: 'mes[ei]', quarter: 'trimestr[ei]', year: 'ann[oi]',
    workday: '(?:giorn[oi] (?:feriali?|lavorativ[oi]))', weekend: '(?:fine settimana|week ?-?end)',
    shorthand: [['quotidianamente|quotidiano|giornaliero', 'every day'], ['settimanalmente|settimanale', 'every week'],
      ['mensilmente|mensile', 'every month'], ['annualmente|annuale', 'every year']],
    positions: [['prim[oa]', '1st'], ['second[oa]', '2nd'], ['terz[oa]', '3rd'], ['quart[oa]', '4th'], ['ultim[oa]', 'last']],
    ofTheMonth: '(?:\\s+(?:del|di ogni) mese)?', at: '(?:alle ore|alle|ore)', and: 'e',
    from: '(?:a partire dal|a partire da|dal)', until: '(?:fino al|fino a)',
  },
};

const nl: LanguagePack = {
  months: ['januari|jan', 'februari|feb', 'maart|mrt', 'april|apr', 'mei', 'juni|jun',
    'juli|jul', 'augustus|aug', 'september|sept|sep', 'oktober|okt', 'november|nov', 'december|dec'],
  weekdays: ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag']
    .map((day) => `\\b(?:(?:aanstaande|volgende|komende) )?${day}(?:ochtend|morgen|middag|avond|nacht)?\\b`),
  days: [
    [/\b(?:vanavond|vannacht|vanmiddag|vanochtend|vanmorgen)\b/, 0], [/\bvandaag\b/, 0],
    [/\bovermorgen\b/, 2], [/\bmorgen(?:ochtend|middag|avond|nacht)?\b/, 1],
  ],
  nextWeek: /\b(?:de )?volgende week\b/,
  relative: /\bover\s+(\d{1,3}|een)\s+(dagen|dag|weken|week|maanden|maand)\b/,
  weekUnit: /^we[ek]/,
  monthUnit: /^maand/,
  offset: /\bover\s+(\d{1,3}|een|twee|drie|vier|vijf|zes|tien)\s*(uren|uur|u|minuten|minuut|min)\b/,
  hourUnit: /^u/,
  amounts: { een: 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, tien: 10 },
  weekend: /\b(?:dit|komend) weekend\b/,
  nextWeekend: /\bvolgend weekend\b/,
  nextMonth: /\bvolgende maand\b/,
  nextYear: /\bvolgend jaar\b/,
  times: [/\bom\s+(\d{1,2})(?:[:.](\d{2}))?(?:\s*uur\b|u\b)?/, /\b(\d{1,2})(?:[:.](\d{2}))?\s*uur\b/],
  dayParts: [
    [/\btussen de middag\b/, 12], [/(?:\b|morgen|dag|van)(?:ochtend|ochtends)\b/, 9], [/dagmorgen\b|\bvanmorgen\b|\b's morgens\b/, 9],
    [/(?:\b|morgen|dag|van)(?:middag|middags)\b/, 14], [/(?:\b|morgen|dag|van)(?:avond|avonds)\b/, 19],
    [/(?:\b|morgen|dag|van)(?:nacht|nachts)\b/, 21],
  ],
  ofMonth: '',
  suggestions: ['vandaag', 'morgen', 'overmorgen', 'volgende week', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'],
  repeat: {
    every: '(?:om de|elke|elk|iedere|ieder)', other: 'andere',
    hour: '(?:uur|uren)', day: '(?:dag|dagen)', week: '(?:week|weken)', month: '(?:maand|maanden)',
    quarter: '(?:kwartaal|kwartalen)', year: '(?:jaar|jaren)',
    workday: '(?:werkdag|werkdagen)', weekend: 'weekend(?:en)?',
    shorthand: [['dagelijks', 'every day'], ['wekelijks', 'every week'], ['maandelijks', 'every month'], ['jaarlijks', 'every year']],
    positions: [['eerste', '1st'], ['tweede', '2nd'], ['derde', '3rd'], ['vierde', '4th'], ['laatste', 'last']],
    ofTheMonth: '(?:\\s+van de maand)?', at: 'om', and: 'en',
    from: '(?:vanaf)', until: '(?:tot en met|tot)',
  },
};

/* "segunda", "quarta", "quinta" and "sexta" also count things ("segunda reunião"),
   so on their own they are a day only where nothing but a time can follow. */
const ptDay = (name: string): string =>
  `\\b(?:(?:na |proxima |nesta )${name}(?:[- ]feira)?|${name}[- ]feira|${name}(?=\\s*(?:$|as \\d|de manha|a tarde|a noite)))(?: que vem)?\\b`;

const pt: LanguagePack = {
  months: ['janeiro|jan', 'fevereiro|fev', 'marco|mar', 'abril|abr', 'maio|mai', 'junho|jun',
    'julho|jul', 'agosto|ago', 'setembro|set', 'outubro|out', 'novembro|nov', 'dezembro|dez'],
  weekdays: ['\\b(?:no |proximo |neste )?domingo(?: que vem)?\\b', ptDay('segunda'), ptDay('terca'), ptDay('quarta'),
    ptDay('quinta'), ptDay('sexta'), '\\b(?:no |proximo |neste )?sabado(?: que vem)?\\b'],
  days: [
    [/\b(?:hoje a noite|esta noite|esta manha|esta tarde)\b/, 0], [/\bhoje\b/, 0],
    [/\bdepois de amanha\b/, 2], [/\bamanha\b/, 1],
  ],
  nextWeek: /\b(?:na )?(?:proxima semana|semana que vem)\b/,
  relative: /\b(?:em|daqui a)\s+(\d{1,3}|um|uma)\s+(dias|dia|semanas|semana|meses|mes)\b/,
  weekUnit: /^seman/,
  monthUnit: /^mes/,
  offset: /\b(?:em|daqui a)\s+(\d{1,3}|um|uma|duas|dois|tres|quatro|cinco|seis|dez)\s*(horas|hora|h|minutos|minuto|min)\b/,
  hourUnit: /^h/,
  amounts: { um: 1, uma: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, dez: 10 },
  weekend: /\b(?:(?:este|neste|no) )?fim de semana\b/,
  nextWeekend: /\b(?:no )?(?:proximo fim de semana|fim de semana que vem)\b/,
  nextMonth: /\b(?:no )?(?:proximo mes|mes que vem)\b/,
  nextYear: /\b(?:no )?(?:proximo ano|ano que vem)\b/,
  // "as 3 tarefas" is three tasks: "às" needs its hour mark, or to end the line.
  times: [/\bas\s+(\d{1,2})(?:(?:[:h](\d{2}))|\s*(?:h|horas)\b|(?=\s*$))/],
  dayParts: [
    [/\bmeio[- ]dia\b/, 12], [/\b(?:(?:de|da|pela|a|esta) )manha\b/, 9], [/\b(?:(?:de|da|a|esta) )tarde\b/, 14],
    [/\b(?:(?:de|da|a|esta) )noite\b/, 19],
  ],
  ofMonth: '(?:de\\s+)?',
  suggestions: ['hoje', 'amanhã', 'depois de amanhã', 'próxima semana', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'],
  repeat: {
    every: '(?:a cada|todos os|todas as|todo|toda|cada)', other: 'outr[oa]',
    hour: 'horas?', day: 'dias?', week: 'semanas?', month: '(?:mes|meses)', quarter: 'trimestres?', year: 'anos?',
    workday: '(?:dias? uteis|dia util)', weekend: '(?:fim de semana|fins de semana)',
    shorthand: [['diariamente', 'every day'], ['semanalmente', 'every week'], ['mensalmente', 'every month'], ['anualmente', 'every year']],
    positions: [['primeir[oa]', '1st'], ['segund[oa](?= )', '2nd'], ['terceir[oa]', '3rd'], ['quart[oa](?= )', '4th'], ['ultim[oa]', 'last']],
    ofTheMonth: '(?:\\s+do mes)?', at: 'as', and: 'e',
    from: '(?:a partir de|a partir do)', until: '(?:ate)',
  },
};

registerPacks({ it, nl, 'pt-BR': pt }, readPackRecurrence);
