/**
 * The words of the activity log, in both languages.
 *
 * Kept beside the feature rather than in the main dictionaries while the log
 * is a prototype: the English dictionary is in the entry chunk, and the log
 * is a lazy chunk. If a design is chosen, these move into `src/i18n`.
 */
type Lang = 'en' | 'fr';
const words = {
  en: {
    title: 'Activity', history: 'History', comments: 'Comments', showActivity: 'Show activity',
    close: 'Close', thisTask: 'this task', you: 'You', someone: 'Someone', aTask: 'a task', aProject: 'a project',
    'kind.all': 'All', 'kind.added': 'Added', 'kind.updated': 'Edited', 'kind.completed': 'Completed', 'kind.deleted': 'Deleted', 'kind.comment': 'Comments',
    'period.7d': 'Last 7 days', 'period.30d': 'Last 30 days', 'period.all': 'Everything',
    everyone: 'Everyone', filters: 'Filters',
    'verb.added': 'added', 'verb.completed': 'completed', 'verb.uncompleted': 'reopened', 'verb.deleted': 'deleted',
    'verb.updated': 'edited', 'verb.content': 'renamed', 'verb.due': 'rescheduled', 'verb.assignee': 'reassigned',
    'verb.description': 'edited the description of', 'verb.priority': 'changed the priority of', 'verb.project': 'moved',
    'verb.comment': 'commented on', 'verb.commented': 'commented', 'verb.archived': 'archived', 'verb.unarchived': 'restored', 'verb.shared': 'shared', 'verb.left': 'left', 'verb.moved': 'moved', 'verb.section': 'moved', 'verb.other': 'edited',
    'to.nobody': 'nobody', 'to.noDate': 'no date', 'field.due': 'Date', 'field.assignee': 'Assignee', 'field.content': 'Title', 'field.description': 'Description', 'field.priority': 'Priority', 'field.project': 'Project', 'field.section': 'Section',
    changes: '{n} changes', change: '1 change', people: '{n} people',
    loading: 'Reading the activity…', retry: 'Try again',
    errorTitle: 'The activity could not be read', errorBody: 'Todoist did not answer. Nothing was changed.',
    emptyTask: 'Nothing has happened to this task yet.', emptyProject: 'Nothing has happened in this project in this period.', emptyAll: 'No activity in this period.',
    emptyFiltered: 'Nothing matches these filters.', clear: 'Clear filters',
    limitTitle: 'Your plan keeps a short history', limitBody: 'The free plan shows the last 7 days of activity. Paid plans keep more.',
    more: 'Show 30 more', moreLoading: 'Loading…', capped: 'That is as far back as this list goes. Narrow it with the filters to look further.',
    freeNote: 'Free plan: the log covers the last 7 days.',
    shown: '{n} events', reopen: 'Reopen', open: 'Open',
    emptyComments: 'No comments on this project yet.', commentsReadOnly: 'Project comments are shown here for reading. Write them in Todoist for now.',
    activityOf: 'Activity of {name}', eventsMenu: 'Comments', 'nav.activity': 'Activity', allProjects: 'All projects', global: 'Everything in your account', on: 'on', in: 'in', historyHint: 'Opened on demand: nothing is read until you open it.',
  },
  fr: {
    title: 'Activité', history: 'Historique', comments: 'Commentaires', showActivity: 'Afficher l’activité',
    close: 'Fermer', thisTask: 'cette tâche', you: 'Vous', someone: 'Quelqu’un', aTask: 'une tâche', aProject: 'un projet',
    'kind.all': 'Tout', 'kind.added': 'Ajouts', 'kind.updated': 'Modifications', 'kind.completed': 'Terminées', 'kind.deleted': 'Suppressions', 'kind.comment': 'Commentaires',
    'period.7d': '7 derniers jours', 'period.30d': '30 derniers jours', 'period.all': 'Tout',
    everyone: 'Tout le monde', filters: 'Filtres',
    'verb.added': 'a ajouté', 'verb.completed': 'a terminé', 'verb.uncompleted': 'a rouvert', 'verb.deleted': 'a supprimé',
    'verb.updated': 'a modifié', 'verb.content': 'a renommé', 'verb.due': 'a replanifié', 'verb.assignee': 'a réassigné',
    'verb.description': 'a modifié la description de', 'verb.priority': 'a changé la priorité de', 'verb.project': 'a déplacé',
    'verb.comment': 'a commenté', 'verb.commented': 'a commenté', 'verb.archived': 'a archivé', 'verb.unarchived': 'a restauré', 'verb.shared': 'a partagé', 'verb.left': 'a quitté', 'verb.moved': 'a déplacé', 'verb.section': 'a déplacé', 'verb.other': 'a modifié',
    'to.nobody': 'personne', 'to.noDate': 'sans date', 'field.due': 'Date', 'field.assignee': 'Assigné à', 'field.content': 'Titre', 'field.description': 'Description', 'field.priority': 'Priorité', 'field.project': 'Projet', 'field.section': 'Section',
    changes: '{n} changements', change: '1 changement', people: '{n} personnes',
    loading: 'Lecture de l’activité…', retry: 'Réessayer',
    errorTitle: 'L’activité n’a pas pu être lue', errorBody: 'Todoist n’a pas répondu. Rien n’a été modifié.',
    emptyTask: 'Rien ne s’est encore passé pour cette tâche.', emptyProject: 'Rien ne s’est passé dans ce projet sur cette période.', emptyAll: 'Aucune activité sur cette période.',
    emptyFiltered: 'Rien ne correspond à ces filtres.', clear: 'Effacer les filtres',
    limitTitle: 'Votre offre garde un historique court', limitBody: 'L’offre gratuite montre les 7 derniers jours d’activité. Les offres payantes en gardent davantage.',
    more: 'Afficher 30 de plus', moreLoading: 'Chargement…', capped: 'La liste ne remonte pas plus loin. Affinez avec les filtres pour chercher plus loin.',
    freeNote: 'Offre gratuite : le journal couvre les 7 derniers jours.',
    shown: '{n} événements', reopen: 'Rouvrir', open: 'Ouvrir',
    emptyComments: 'Aucun commentaire sur ce projet pour l’instant.', commentsReadOnly: 'Les commentaires du projet sont affichés ici en lecture. Pour en écrire, passez par Todoist pour l’instant.',
    activityOf: 'Activité de {name}', eventsMenu: 'Commentaires', 'nav.activity': 'Activité', allProjects: 'Tous les projets', global: 'Tout votre compte', on: 'sur', in: 'dans', historyHint: 'Ouvert à la demande : rien n’est lu avant que vous l’ouvriez.',
  },
} as const;

export type ActivityKey = keyof typeof words.en;

export function activityText(locale: Lang) {
  const table = words[locale] as Record<string, string>;
  return (key: ActivityKey, values?: Record<string, string | number>): string => {
    let out = table[key] ?? (words.en as Record<string, string>)[key] ?? key;
    if (values) for (const [name, value] of Object.entries(values)) out = out.replace(`{${name}}`, String(value));
    return out;
  };
}
export type ActivityT = ReturnType<typeof activityText>;
