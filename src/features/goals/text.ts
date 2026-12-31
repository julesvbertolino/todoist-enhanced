/* The goal screens' own words, in their lazy chunk: the entry bundle only
   carries the page's name and the menu line (see i18n). `{n}` is a number. */
import { useT } from '@/hooks/useT';
import type { Locale } from '@/i18n';

const en = {
  goals: 'Goals', goal: 'Goal', none: 'No goal', create: 'New goal', edit: 'Edit goal', manage: 'Manage', close: 'Close', cancel: 'Cancel',
  save: 'Save', add: 'Create goal', active: 'In progress', paused: 'Paused', achieved: 'Achieved',
  emptyTitle: 'What’s your first goal?', emptyBody: 'Bring together projects, sections or tasks you already have in Todoist. Follow up to five goals at a time.',
  noneActive: 'No goal in progress.', limitActive: 'Five goals in progress. Pause one to add another.', limitOpen: 'Ten open goals. Mark one as achieved to create another.',
  track: 'On track', attention: 'Needs attention', finished: 'All done', noDate: 'No date', achievedOn: 'Achieved on {d}',
  tasks: '{n} of {m} tasks', nothing: 'No tasks left.', recurring: 'Recurring, outside the progress',
  title: 'Title', example: 'Publish my portfolio', content: 'What counts', projects: 'Projects', sections: 'Sections', picked: 'Tasks',
  noMatch: 'No results', leaves: 'Will leave “{g}”', inside: 'In “{g}”',
  count: ['{n} task left', '{n} tasks left'], future: ', and future ones', later: 'You can add more later',
  pause: 'Pause', reopen: 'Reopen', reopenFull: 'Reopen · 5 in progress', achieve: 'Mark as achieved', remove: 'Delete goal',
  removeTitle: 'Delete “{g}”?', removeBody: 'Only the goal is deleted. Its projects, sections and tasks stay in Todoist.', removeConfirm: 'Delete',
  link: 'Add to a goal', linkTask: 'This task will count towards the goal you choose.', linkProject: 'Current and future tasks of this project will count towards the goal you choose.',
  linkSection: 'Current and future tasks of this section will count towards the goal you choose.', unlink: 'Remove from goal', addTasks: 'Link tasks',
  full: 'Too many linked tasks for one goal. Link their project or section instead.', achievedFull: 'Thirty achieved goals. Delete one to add another.', refused: 'Todoist did not save this goal. Try again.',
  find: 'Search projects, sections and tasks', drop: 'Remove {g}', nothingYet: 'Nothing counts towards this goal yet.',
};
type Text = typeof en;
const fr: Text = {
  goals: 'Objectifs', goal: 'Objectif', none: 'Aucun objectif', create: 'Nouvel objectif', edit: 'Modifier l’objectif', manage: 'Gérer', close: 'Fermer', cancel: 'Annuler',
  save: 'Enregistrer', add: 'Créer l’objectif', active: 'En cours', paused: 'En pause', achieved: 'Atteints',
  emptyTitle: 'Quel est votre premier objectif ?', emptyBody: 'Regroupez des projets, des sections ou des tâches que vous avez déjà dans Todoist. Suivez jusqu’à cinq objectifs en même temps.',
  noneActive: 'Aucun objectif en cours.', limitActive: 'Cinq objectifs en cours. Mettez-en un en pause pour en ajouter un autre.', limitOpen: 'Dix objectifs ouverts. Marquez un objectif comme atteint pour en créer un autre.',
  track: 'En bonne voie', attention: 'À relancer', finished: 'Tout est terminé', noDate: 'Sans date', achievedOn: 'Atteint le {d}',
  tasks: '{n} / {m} tâches', nothing: 'Aucune tâche restante.', recurring: 'Récurrentes, hors progression',
  title: 'Titre', example: 'Publier mon portfolio', content: 'Ce qui compte', projects: 'Projets', sections: 'Sections', picked: 'Tâches',
  noMatch: 'Aucun résultat', leaves: 'Quittera « {g} »', inside: 'Dans « {g} »',
  count: ['{n} tâche restante', '{n} tâches restantes'], future: ', et les futures', later: 'Vous pourrez compléter plus tard',
  pause: 'Mettre en pause', reopen: 'Réactiver', reopenFull: 'Réactiver · 5 en cours', achieve: 'Marquer comme atteint', remove: 'Supprimer l’objectif',
  removeTitle: 'Supprimer « {g} » ?', removeBody: 'Seul l’objectif est supprimé. Ses projets, sections et tâches restent dans Todoist.', removeConfirm: 'Supprimer',
  link: 'Associer à un objectif', linkTask: 'Cette tâche comptera dans l’objectif choisi.', linkProject: 'Les tâches actuelles et futures du projet compteront dans l’objectif choisi.',
  linkSection: 'Les tâches actuelles et futures de la section compteront dans l’objectif choisi.', unlink: 'Retirer de l’objectif', addTasks: 'Associer des tâches',
  full: 'Trop de tâches liées à un seul objectif. Associez plutôt leur projet ou leur section.', achievedFull: 'Trente objectifs atteints. Supprimez-en un pour en ajouter un autre.', refused: 'Todoist n’a pas enregistré cet objectif. Réessayez.',
  find: 'Rechercher un projet, une section, une tâche', drop: 'Retirer {g}', nothingYet: 'Rien ne compte encore dans cet objectif.',
};
const it: Text = {
  goals: 'Obiettivi', goal: 'Obiettivo', none: 'Nessun obiettivo', create: 'Nuovo obiettivo', edit: 'Modifica obiettivo', manage: 'Gestisci', close: 'Chiudi', cancel: 'Annulla',
  save: 'Salva', add: 'Crea obiettivo', active: 'In corso', paused: 'In pausa', achieved: 'Raggiunti',
  emptyTitle: 'Qual è il tuo primo obiettivo?', emptyBody: 'Riunisci progetti, sezioni o attività che hai già in Todoist. Segui fino a cinque obiettivi alla volta.',
  noneActive: 'Nessun obiettivo in corso.', limitActive: 'Cinque obiettivi in corso. Mettine uno in pausa per aggiungerne un altro.', limitOpen: 'Dieci obiettivi aperti. Segnane uno come raggiunto per crearne un altro.',
  track: 'In linea', attention: 'Da riprendere', finished: 'Tutto completato', noDate: 'Senza data', achievedOn: 'Raggiunto il {d}',
  tasks: '{n} di {m} attività', nothing: 'Nessuna attività rimasta.', recurring: 'Ricorrenti, fuori dal progresso',
  title: 'Titolo', example: 'Pubblicare il mio portfolio', content: 'Cosa conta', projects: 'Progetti', sections: 'Sezioni', picked: 'Attività',
  noMatch: 'Nessun risultato', leaves: 'Lascerà “{g}”', inside: 'In “{g}”',
  count: ['{n} attività rimasta', '{n} attività rimaste'], future: ', e quelle future', later: 'Potrai completarlo più tardi',
  pause: 'Metti in pausa', reopen: 'Riattiva', reopenFull: 'Riattiva · 5 in corso', achieve: 'Segna come raggiunto', remove: 'Elimina obiettivo',
  removeTitle: 'Eliminare “{g}”?', removeBody: 'Viene eliminato solo l’obiettivo. Progetti, sezioni e attività restano in Todoist.', removeConfirm: 'Elimina',
  link: 'Aggiungi a un obiettivo', linkTask: 'Questa attività conterà per l’obiettivo scelto.', linkProject: 'Le attività attuali e future del progetto conteranno per l’obiettivo scelto.',
  linkSection: 'Le attività attuali e future della sezione conteranno per l’obiettivo scelto.', unlink: 'Rimuovi dall’obiettivo', addTasks: 'Collega attività',
  full: 'Troppe attività collegate a un solo obiettivo. Collega invece il progetto o la sezione.', achievedFull: 'Trenta obiettivi raggiunti. Eliminane uno per aggiungerne un altro.', refused: 'Todoist non ha salvato questo obiettivo. Riprova.',
  find: 'Cerca progetti, sezioni e attività', drop: 'Rimuovi {g}', nothingYet: 'Niente conta ancora per questo obiettivo.',
};
const nl: Text = {
  goals: 'Doelen', goal: 'Doel', none: 'Geen doel', create: 'Nieuw doel', edit: 'Doel bewerken', manage: 'Beheren', close: 'Sluiten', cancel: 'Annuleren',
  save: 'Opslaan', add: 'Doel maken', active: 'Bezig', paused: 'Gepauzeerd', achieved: 'Behaald',
  emptyTitle: 'Wat is je eerste doel?', emptyBody: 'Breng projecten, secties of taken samen die je al in Todoist hebt. Volg tot vijf doelen tegelijk.',
  noneActive: 'Geen lopend doel.', limitActive: 'Vijf lopende doelen. Pauzeer er een om een ander toe te voegen.', limitOpen: 'Tien open doelen. Markeer er een als behaald om een nieuw doel te maken.',
  track: 'Op schema', attention: 'Vraagt aandacht', finished: 'Alles klaar', noDate: 'Geen datum', achievedOn: 'Behaald op {d}',
  tasks: '{n} van {m} taken', nothing: 'Geen taken over.', recurring: 'Terugkerend, telt niet mee',
  title: 'Titel', example: 'Mijn portfolio publiceren', content: 'Wat telt mee', projects: 'Projecten', sections: 'Secties', picked: 'Taken',
  noMatch: 'Geen resultaten', leaves: 'Verlaat ‘{g}’', inside: 'In ‘{g}’',
  count: ['{n} taak over', '{n} taken over'], future: ', en toekomstige', later: 'Je kunt dit later aanvullen',
  pause: 'Pauzeren', reopen: 'Heropenen', reopenFull: 'Heropenen · 5 bezig', achieve: 'Markeren als behaald', remove: 'Doel verwijderen',
  removeTitle: '‘{g}’ verwijderen?', removeBody: 'Alleen het doel wordt verwijderd. Projecten, secties en taken blijven in Todoist.', removeConfirm: 'Verwijderen',
  link: 'Aan een doel toevoegen', linkTask: 'Deze taak telt mee voor het gekozen doel.', linkProject: 'Huidige en toekomstige taken van dit project tellen mee voor het gekozen doel.',
  linkSection: 'Huidige en toekomstige taken van deze sectie tellen mee voor het gekozen doel.', unlink: 'Uit doel verwijderen', addTasks: 'Taken koppelen',
  full: 'Te veel gekoppelde taken voor één doel. Koppel liever het project of de sectie.', achievedFull: 'Dertig behaalde doelen. Verwijder er een om een ander toe te voegen.', refused: 'Todoist heeft dit doel niet opgeslagen. Probeer het opnieuw.',
  find: 'Projecten, secties en taken zoeken', drop: '{g} verwijderen', nothingYet: 'Er telt nog niets mee voor dit doel.',
};
const pt: Text = {
  goals: 'Metas', goal: 'Meta', none: 'Nenhuma meta', create: 'Nova meta', edit: 'Editar meta', manage: 'Gerenciar', close: 'Fechar', cancel: 'Cancelar',
  save: 'Salvar', add: 'Criar meta', active: 'Em andamento', paused: 'Pausadas', achieved: 'Alcançadas',
  emptyTitle: 'Qual é a sua primeira meta?', emptyBody: 'Reúna projetos, seções ou tarefas que você já tem no Todoist. Acompanhe até cinco metas ao mesmo tempo.',
  noneActive: 'Nenhuma meta em andamento.', limitActive: 'Cinco metas em andamento. Pause uma para adicionar outra.', limitOpen: 'Dez metas abertas. Marque uma como alcançada para criar outra.',
  track: 'No caminho certo', attention: 'Precisa de atenção', finished: 'Tudo concluído', noDate: 'Sem data', achievedOn: 'Alcançada em {d}',
  tasks: '{n} de {m} tarefas', nothing: 'Nenhuma tarefa restante.', recurring: 'Recorrentes, fora do progresso',
  title: 'Título', example: 'Publicar meu portfólio', content: 'O que conta', projects: 'Projetos', sections: 'Seções', picked: 'Tarefas',
  noMatch: 'Nenhum resultado', leaves: 'Sairá de “{g}”', inside: 'Em “{g}”',
  count: ['{n} tarefa restante', '{n} tarefas restantes'], future: ', e as futuras', later: 'Você pode completar depois',
  pause: 'Pausar', reopen: 'Reativar', reopenFull: 'Reativar · 5 em andamento', achieve: 'Marcar como alcançada', remove: 'Excluir meta',
  removeTitle: 'Excluir “{g}”?', removeBody: 'Só a meta é excluída. Os projetos, seções e tarefas continuam no Todoist.', removeConfirm: 'Excluir',
  link: 'Adicionar a uma meta', linkTask: 'Esta tarefa contará para a meta escolhida.', linkProject: 'As tarefas atuais e futuras do projeto contarão para a meta escolhida.',
  linkSection: 'As tarefas atuais e futuras da seção contarão para a meta escolhida.', unlink: 'Remover da meta', addTasks: 'Vincular tarefas',
  full: 'Tarefas demais vinculadas a uma só meta. Vincule o projeto ou a seção.', achievedFull: 'Trinta metas alcançadas. Exclua uma para adicionar outra.', refused: 'O Todoist não salvou esta meta. Tente novamente.',
  find: 'Buscar projetos, seções e tarefas', drop: 'Remover {g}', nothingYet: 'Nada conta para esta meta ainda.',
};
const ALL: Record<Locale, Text> = { en, fr, it, nl, 'pt-BR': pt };

export function useGoalText() {
  const { locale } = useT();
  const text = ALL[locale];
  const say = (key: keyof Text, values: Record<string, string | number> = {}) => {
    const line = text[key];
    // French and Brazilian Portuguese count zero as one.
    const many = Number(values.n) > 1 || (Number(values.n) === 0 && locale !== 'fr' && locale !== 'pt-BR');
    return (typeof line === 'string' ? line : line[many ? 1 : 0]).replace(/\{(\w)\}/g, (_all, name: string) => String(values[name] ?? ''));
  };
  return { say, locale };
}
