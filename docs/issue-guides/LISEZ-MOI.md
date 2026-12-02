# Guides des issues : index

Guides publiés dans les issues GitHub le 22 décembre 2026. Décisions prises : 594, 619, et « étiquette » pour 631. Code de référence : `staging` à `67c5994` (2.48.0).

## Déjà suffisante (20)

| Issue | Type | Priorité | Effort | En bref |
|---|---|---|---|---|
| [624](624.md) | Bug | P2 | Light | Unreadable contrast: green delta in light mode and white text on pale accents **→ Un sélecteur à corriger + 6 endroits restants, liste à jour** |
| [698](698.md) | Bug | P3 | Light | New project modal: visual glitches (title alignment, workspace padding, parent icons, Team avatar) **→ 4 défauts visuels, règles CSS exactes localisées** |
| [664](664.md) | Bug | P3 | Light | Row hover actions stay visible on a task after it was selected **→ Règles CSS exactes listées ; :focus-visible** |
| [663](663.md) | Feature | P3 | Heavy | Board view: add the ability to collapse a column **→ Très complète ; le vrai piège est le calcul de défilement à largeur fixe** |
| [628](628.md) | Design | P3 | Light | Align task detail subtasks, past deadlines and the Table view with the shared component language **→ Références à jour, corrections indépendantes** |
| [627](627.md) | Bug | P3 | Light | Calendar and mobile: 6 px sticky gap, 9–10 px text, empty Pomodoro media query, LoadRing without details **→ Références à jour ; un point sans doute déjà réglé** |
| [623](623.md) | Bug | P3 | Light | Insights: French hour format in English, tasks per day rounded to 0, "45min" without a space **→ Deux autres endroits à corriger en même temps** |
| [620](620.md) | Bug | P3 | Light | "X without estimate" opens the unfiltered list, and switching Dark ↔ AMOLED with a custom accent keeps a stale sidebar colour **→ Un 4e écran concerné : les listes simples** |
| [617](617.md) | Bug | P3 | Heavy | Markdown: snake_case turns italic, plainTitle keeps italics and breaks URLs with parentheses, quotes split into several blocks **→ Confirmé par exécution ; pièges : __gras__, éditeur, regex lentes** |
| [608](608.md) | Feature | P3 | Heavy | Explore a day strip for navigating the Today view — design first **→ Design choisi et complet : prête à développer** |
| [580](580.md) | Feature | P3 | Heavy | Date picker: mark the days a recurring task will fall on **→ Moteur vérifié ; un cas du plan de test à corriger** |
| [566](566.md) | Feature | P3 | Heavy | Calendar: filter the No date drawer and cap the all-day band with "+N" **→ Points d'ancrage exacts ; glisser-déposer déjà compatible** |
| [558](558.md) | Bug | P3 | Heavy | Shortcuts on AZERTY and during IME input: ⌘= toggles the sidebar, 1–4 do nothing, no "Go to" cue **→ Précis ; ordre de traitement et piège du pavé numérique** |
| [555](555.md) | Bug | P3 | Heavy | OAuth and uploads: typed errors on non-JSON responses, size check, cancellation and blob cleanup **→ Deux sujets indépendants ; limite de taille : elle vient du compte** |
| [554](554.md) | Bug | P3 | Light | Comments: validate attachment URLs before rendering them as links or images **→ Prête ; petite fonction + un test** |
| [552](552.md) | Feature | P3 | Heavy | Performance: global MutationObserver in segSlider and unmemoized table contexts re-render every row **→ Diagnostic confirmé ; à livrer en 3 changements mesurés** |
| [550](550.md) | Feature | P3 | Heavy | Performance: useData() subscribes to all prefs and selection; one full index rebuild per subtask in task detail **→ Confirmée ; plan précis et piège du filtre par défaut** |
| [630](630.md) | Bug | P4 | Light | French copy: remove the 4 informal "tu" forms and fix typography in EN and FR **→ Lignes à jour + un toast oublié, hors fichiers de traduction** |
| [564](564.md) | Design | P4 | Light | Show active filters within the display button **→ Reste 2 panneaux ; classe et modèle existants** |
| [382](382.md) | Design | P4 | Heavy | Consolidate the CSS: one place per component, tokens instead of hard-coded values **→ Presque fini : 3 lignes restantes ; recommandation de s'arrêter là** |

## Complétée par le guide (43)

| Issue | Type | Priorité | Effort | En bref |
|---|---|---|---|---|
| [474](474.md) | Bug | P1 | Heavy | Deleted task reappears after reloading the page right after deleting it **→ Cause très probable confirmée dans le code ; correction robuste proposée** |
| [697](697.md) | Bug | P2 | Heavy | Changing a project's parent from Edit project is not reflected in Todoist **→ Cause trouvée : Todoist n'a pas de sous-projets dans un workspace. Plan de test à corriger** |
| [695](695.md) | Feature | P2 | Heavy | Keep the settings comment small so it never nears Todoist's 15,000-character limit **→ Hypothèse confirmée ; il manquait un marqueur de version, indispensable** |
| [516](516.md) | Bug | P2 | Heavy | Recurring tasks: change the time of one occurrence without changing the series **→ Cause trouvée : le sélecteur d'heure réécrit la règle** |
| [490](490.md) | Bug | P2 | Heavy | Side panel open (task, Insights): the main page cannot be clicked until it is closed **→ Cause trouvée : un voile transparent qui capte les clics** |
| [710](710.md) | Bug | P3 | Light | Améliorer le chargement des images du changelog **→ Images du changelog : cause trouvée (chargement en cascade + PNG lourds)** |
| [704](704.md) | Feature | P3 | Heavy | Table view: use the full tag picker (search and create) in the Tags column **→ Un seul sélecteur de tags partagé ; à faire en 2 étapes** |
| [700](700.md) | Bug | P3 | Heavy | Tag view order differs from Todoist with the same Display settings **→ Enquête faite ici : 3 causes confirmées ; reste une décision de produit** |
| [665](665.md) | Bug | P3 | Light | Insights panel: dark text on a dark custom background colour **→ Mécanisme confirmé : fond transparent, seul l'en-tête est recoloré** |
| [635](635.md) | Bug | P3 | Heavy | After midnight, Caps Lock shortcuts, and Settings fields not updated by sync **→ Liste d'endroits complétée ; ne pas mettre un minuteur par ligne** |
| [629](629.md) | Bug | P3 | Light | Accessibility: fake checkbox in Issues, invalid role="radio" attributes, Search combobox, removed focus rings **→ Références à jour ; 1 point semble déjà réglé** |
| [622](622.md) | Bug | P3 | Light | Subtask time counted twice in Calendar and Search, false "No results", unbatched multi-card drag and inaccurate toasts **→ Point 1 déjà corrigé pour les durées ; 3 points restent** |
| [621](621.md) | Bug | P3 | Heavy | Composer and shorthand: defaults lost when refusing a detection, pasted lists ignore the project, two durations, "À 2h" read as a duration **→ « À 2h » ne se reproduit plus ; les 3 autres points confirmés** |
| [618](618.md) | Bug | P3 | Light | Raw Markdown shown in Calendar cards, ⌘K, Pomodoro, the ⌘⌫ confirmation and notifications **→ Liste d'écrans complétée (12 endroits) ; après #617** |
| [602](602.md) | Design | P3 | Light | Soften colored background gradients to stay closer to the selected color **→ Fonction et valeurs exactes ; proposition chiffrée à valider sur captures** |
| [597](597.md) | Feature | P3 | Light | Date detection: recognise "every weekday", "every workday", "ev weekday" and "everyday" **→ Hypothèse fausse dans l'issue : 2 formes sur 4 marchent déjà** |
| [596](596.md) | Feature | P3 | Heavy | Composer: type "this week" or "this month" to set Anytime this week/month **→ Phrases et étapes précisées ; interaction avec le code des raccourcis** |
| [595](595.md) | Bug | P3 | Heavy | Composer: ignoring a detected date phrase should restore the date chosen before **→ Mécanisme précisé ; à traiter avec #621 (point 1)** |
| [585](585.md) | Bug | P3 | Heavy | Application links (deep links) show as raw text in tasks **→ Cas en échec identifiés par exécution (4 formes)** |
| [584](584.md) | Feature | P3 | Heavy | Upcoming: a Display switch to hide future occurrences of repeating tasks **→ Piège trouvé : la préférence existante est désactivée par défaut** |
| [578](578.md) | Bug | P3 | Heavy | Sort by project does not follow the order of the project list **→ Confirmée ; la fonction de rang existe déjà, liste d'appelants à jour** |
| [559](559.md) | Bug | P3 | Heavy | Overlays: inert background, reliable focus trap, anchored sheets kept inside the viewport **→ Précise la règle « modal ou non » ; à faire avec #490** |
| [556](556.md) | Feature | P3 | Light | Error screen: offer "Clear local cache and reload" and "Copy technical details" **→ Fonctions existantes repérées, attention aux données à ne pas copier** |
| [551](551.md) | Feature | P3 | Heavy | Performance: closed overlays (Insights, Search, Composer…) keep computing on every sync **→ À moitié fait : reste 4 fenêtres sur 8** |
| [549](549.md) | Feature | P3 | Heavy | Workspace page: add and remove members, change your own role with Todoist's safeguards **→ API vérifiée dans la doc : commandes et règles fournies** |
| [533](533.md) | Feature | P3 | Heavy | Search: Todoist filter queries such as "today & #home" return nothing **→ Le moteur de filtres existe déjà ; approche recommandée tranchée** |
| [532](532.md) | Bug | P3 | Heavy | Calendar view: short tasks are unreadable, give events a minimum visual height **→ Solution chiffrée : 22 px, couloirs calculés sur la hauteur affichée** |
| [517](517.md) | Feature | P3 | Heavy | Italian: translate the whole app and parse Italian dates in the composer, with a language dropdown **→ À faire en premier parmi les langues : découpage en 4 PR** |
| [496](496.md) | Bug | P3 | Light | Fix incorrect project colors in Review > Weekly Review > Where the work went **→ Cause trouvée : couleurs de série au lieu de celles du projet** |
| [493](493.md) | Feature | P3 | Heavy | Explore searching and reopening completed tasks **→ Le commentaire tranche le besoin : 3 livraisons définies** |
| [485](485.md) | Bug | P3 | Heavy | Accent colour: keep titles readable with pale colours and remove the darkening on hover **→ Fonction exacte + méthode : garantir le contraste d'une seule variable** |
| [441](441.md) | Feature | P3 | Heavy | Archived projects: browse them and restore them **→ API vérifiée ; le plan de test doit changer (pas de retour « à sa place »)** |
| [378](378.md) | Bug | P3 | Heavy | Dark mode: make colours consistent and readable **→ Remesurée : 3 points réglés, 3 à corriger, valeurs fournies** |
| [637](637.md) | Design | P4 | Light | Load thresholds disagree: LoadRing 70 %, summariseLoad 80 %, loadTone 95 % **→ Le seuil 95 % est volontaire (#173) ; proposition concrète** |
| [632](632.md) | Bug | P4 | Light | Outdated, inaccurate or duplicated strings in en.ts and fr.ts **→ 1 point déjà corrigé ; attention aux clés dynamiques** |
| [626](626.md) | Design | P4 | Light | Remove the remaining text-transform: uppercase from titles and badges **→ Liste de sélecteurs mise à jour (les fichiers ont changé)** |
| [605](605.md) | Design | P4 | Light | Make scrollbars across the app consistent with the sidebar **→ Recommandation : CSS seul, pas la barre JavaScript partout** |
| [604](604.md) | Design | P4 | Light | Sidebar: add top breathing room when the search bar is hidden **→ Correction de deux lignes, endroit exact** |
| [545](545.md) | Feature | P4 | Heavy | Dutch: add interface translation and natural-language task input **→ Dépend de #517 (infrastructure multilingue) ; vocabulaire de départ fourni** |
| [544](544.md) | Feature | P4 | Heavy | Brazilian Portuguese: support natural-language dates and interface translation **→ Prémisse fausse : l'app n'est pas traduite en portugais. Dépend de #517** |
| [529](529.md) | Bug | P4 | Light | Task window: keep a minimum height so it does not grow when editing **→ Cause probable et vraie correction : deux, pas une** |
| [471](471.md) | Feature | P4 | Heavy | Titles: show a link as its label only while editing, without the Markdown **→ Largement livré : le titre passe déjà en éditeur riche ; reste le lien tapé ou collé** |
| [437](437.md) | Feature | P4 | Heavy | Remove superfluous code and comments to lighten the codebase **→ Méthode sûre + pièges (clés dynamiques, commentaires utiles)** |

## Décision à prendre (14)

| Issue | Type | Priorité | Effort | En bref |
|---|---|---|---|---|
| [703](703.md) | Design | P3 | Heavy | Keep the page header and the Display button visible while scrolling **→ En-tête collant : recommandation = barre compacte (option 3)** |
| [696](696.md) | Design | P3 | Light | Improve visibility of today in the date picker **→ À faire avec #580 ; proposition pour distinguer aujourd'hui / choisi** |
| [638](638.md) | Feature | P3 | Heavy | Quarterly recap: follow-up to the yearly recap (#444), off by default **→ Réponses par défaut proposées aux 4 questions ouvertes** |
| [636](636.md) | Bug | P3 | Light | Date detection: "un jour" and "someday" schedule the task in 2 months; French ordinals missing in repeat rules **→ Confirmé ; attention, un test existant affirme le comportement fautif** |
| [619](619.md) | Bug | P3 | Light | Dates: Upcoming overdue bucket, hard-coded week start, rescheduling deadlines, Matrix subtasks and duration rounding **→ 1 décision (échéances) ; tout le reste confirmé** |
| [594](594.md) | Feature | P3 | Heavy | Shortcuts refinements **→ Tableau actuel fourni ; il faut trancher la liste des touches à retirer** |
| [567](567.md) | Feature | P3 | Heavy | Turn ⌘K into a command palette with app actions **→ Découpage en 3 livraisons + décisions avec valeur par défaut** |
| [511](511.md) | Feature | P3 | Heavy | Show "Someday" on tasks and keep @week / @someday tags in sync when a task moves **→ Le glisser-déposer est déjà bon ; 2 décisions, liste des chemins restants** |
| [482](482.md) | Design | P3 | Heavy | Make the phone layout consistent and native-feeling (sizes, alignment, touch targets, sheets) **→ Très utile mais trop gros : découpé en 4 PR ; 2 décisions** |
| [631](631.md) | Design | P4 | Light | Wording: one term per concept (Tag/Étiquette, three names for My Week, anglicisms, UK vs US English) **→ Glossaire proposé, à valider avant toute modification** |
| [625](625.md) | Design | P4 | Light | Dark and AMOLED: coffee callout stays light, Pomodoro subtask checkbox is hard-coded amber, red-tinted shadow **→ Contradiction avec une décision de #382 (jaune « café » volontaire)** |
| [539](539.md) | Feature | P4 | Heavy | Explore weekly, monthly, quarterly and yearly objectives **→ Très gros : à découper en 6 lots ; 1 décision de stockage** |
| [500](500.md) | Design | P4 | Heavy | Sidebar header: room for the full account name and a peek at a collapsed sidebar **→ Deux sujets à séparer ; option recommandée** |
| [486](486.md) | Bug | P4 | Light | Demo mode: a task's project label shows an icon and "Relations" instead of "Personal / Relations" **→ Cause trouvée : comportement voulu sur la page du projet ; décision à prendre** |

## Maquettes d’abord (10)

| Issue | Type | Priorité | Effort | En bref |
|---|---|---|---|---|
| [601](601.md) | Feature | P3 | Heavy | Explore adding a subtask from the task context menu **→ Petite exploration ; une piste recommandée** |
| [592](592.md) | Design | P3 | Heavy | Audit and improve loading states across the app **→ Audit des états de chargement déjà fait ici** |
| [423](423.md) | Design | P3 | Heavy | Simplify the sign-in page while keeping privacy and access clear **→ Maquette à valider ; contraintes et composants réels fournis** |
| [422](422.md) | Design | P3 | Heavy | Simplify settings hierarchy and choice controls **→ À découper en 3 PR après validation ; contrôle existant à réutiliser** |
| [421](421.md) | Design | P3 | Heavy | Simplify and clarify the first-run setup **→ Maquette à valider ; 2 corrections faisables tout de suite** |
| [607](607.md) | Design | P4 | Heavy | Explore richer mobile gestures for selecting, editing and moving tasks — design first **→ Maquettes d'abord ; inventaire de l'existant fourni** |
| [603](603.md) | Design | P4 | Heavy | Explore subtle interface animations — design first **→ Maquettes d'abord ; liste de mouvements candidats fournie** |
| [600](600.md) | Design | P4 | Heavy | Explore task property cards and their placement in the task sidebar **→ Prototype déjà dans le dépôt ; angles de comparaison précisés** |
| [548](548.md) | Feature | P4 | Heavy | Explore and support section descriptions across project views **→ Champ API confirmé ; maquettes à cadrer** |
| [538](538.md) | Design | P4 | Heavy | Explore a focus mode: one task at a time, full screen, through 5 high-fidelity mockups **→ 5 maquettes demandées, contenu de chacune proposé** |

## À vérifier puis fermer (4)

| Issue | Type | Priorité | Effort | En bref |
|---|---|---|---|---|
| [590](590.md) | Bug | P2 | Light | Crash on Someday View **→ Corrigée en 2.45/2.46, confirmée par la personne : à fermer** |
| [444](444.md) | Feature | P3 | Light | Monthly and yearly "Wrapped": a full-screen recap shown on the first visit after the period ends **→ Annuel livré en 2.46, trimestriel suivi par #638 : à fermer** |
| [571](571.md) | Bug | P4 | Light | Table polish: frozen columns ignore row hover, cell max-height conflict, two indent steps **→ Les 3 points sont déjà corrigés sur staging : vérifier puis fermer** |
| [439](439.md) | Feature | P4 | Heavy | Reminders: add, edit and delete time, urgent and location reminders **→ Livré en 2.48 (heure, urgence, cloche) : reste le lieu, à isoler** |

## App Mac (autre dépôt) (2)

| Issue | Type | Priorité | Effort | En bref |
|---|---|---|---|---|
| [513](513.md) | Bug | P3 | Heavy | Spellcheck: right-clicking a misspelled word in a task shows no suggestions **→ Très probablement dans l'app Mac (autre dépôt)** |
| [417](417.md) | Bug | P3 | Heavy | Restore dock/app switcher icon in Enhanced for Todoist **→ App Mac : le code est dans l'autre dépôt, à transférer** |

## Ordre conseillé (dépendances)

- 617 avant 618 et 585
- 595 avec le point 1 de 621
- 635, puis 558, puis 594 (même fichier de raccourcis)
- 696 avec 580
- 559 avec 490
- 624 avec 485, puis 665
- 551, puis 550, puis 552
- 597 avec 636
- 517 avant 544 et 545
- 695 avant 539
- 533, 493 et 567 l’un après l’autre (même zone : la recherche)
- 627 avant 532
- 421 et 422 : maquettes ensemble
