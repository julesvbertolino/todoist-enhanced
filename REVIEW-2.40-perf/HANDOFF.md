# Todoist Enhanced 2.40.0 : revue indépendante de la release performance (#514, #365, #366, #367)

Dépôt : `/Users/julesbertolino/Documents/Codex/2026-11-13/no/work/todoist-enhanced`
Branche locale : `release/2.40.0-performance`, partie de `origin/main` (`8f445c6`, 2.39.0).
Rien n'est commité, poussé ni publié. Ce dossier (`REVIEW-2.40-perf/`) est un document de passation : ne pas le commiter.
`AGENTS.md` porte une modification locale antérieure à ce travail (section « Changelog writing ») : elle n'en fait pas partie.

## 1. Ce qui change, et pourquoi

| Issue | Cause trouvée (mesurée) | Correctif | Fichiers |
|---|---|---|---|
| #514 | Le clic dans la barre latérale ne se voyait qu'une fois la nouvelle page entièrement rendue, dans un seul rendu React synchrone. En plus, l'**ancienne** page se re-rendait en entier à chaque rendu d'`App` (728 lignes sur Week → Month), car `setInsightsOpen` était recréé à chaque rendu et invalidait le `useMemo` de la page. | La page suit `useDeferredValue(route)` : la barre latérale et la barre mobile prennent la route vivante tout de suite, la page est rendue en arrière-plan (interruptible). `setInsightsOpen` est stabilisé (`useCallback`). `InsightsView` ignore un changement de route qui ne la concerne plus (sinon Logbook basculait sur Overview le temps du rendu différé). `.screen` porte `data-route`, la page réellement dessinée. | `src/App.tsx`, `src/views/InsightsView.tsx` |
| #366 | React réécrit `defaultValue` d'un `<textarea>` contrôlé à chaque frappe, ce qui remplace son nœud texte. Dans `.app`, Chrome réévalue alors ses règles `:has()` sur ~11 000 éléments (≈ 25 ms par lettre à ×1). Vérifié par bissection : changer `value`, le style, le miroir ou un `<input>` coûte 0 ms ; supprimer toutes les règles `:has()` ramène le recalcul à 6 éléments. | Le `<textarea>` multiligne de `TaskNameField` n'a plus de `value` React : la valeur est écrite dans un `useLayoutEffect`, seulement si elle diffère (comme React), ce qui conserve le curseur et l'annulation native. **Et** tous les `Overlay` sont rendus par portal dans `document.body` : hors de `.app`, une mutation dans un dialogue coûte 0,1 ms au lieu de 25 à 43 ms. | `src/components/TaskNameField.tsx`, `src/components/overlays/Overlay.tsx` |
| #367 | Ouvrir un dialogue re-rendait toute la page (même cause `setInsightsOpen`), puis chaque mutation du dialogue restylait la page (cause #366). Ouvrir une tâche re-rendait en plus toutes les lignes deux fois : chaque ligne s'abonnait à `selectionAnchor`, qu'elle ne lit qu'au Shift+clic. | `useCallback` (ci-dessus), portal (ci-dessus), lecture de `selectionAnchor` via `useStore.getState()` au moment du Shift+clic. | `src/App.tsx`, `src/components/TaskRow.tsx` |
| #365 | Coût par ligne : chaque ligne calculait la liste triée de tous les projets et sections du menu « Déplacer vers » même fermé ; deux calculs de contraste de couleur par ligne ; ~47 éléments DOM par ligne, dont ~27 d'icônes SVG, la moitié pour des boutons qui ne s'affichent qu'au survol. | Destinations calculées seulement menu ouvert. `colorInk` mis en cache (fonction pure, ~25 couleurs possibles). Icônes des boutons d'action et de la poignée de glisser-déposer montées au premier survol, toucher ou focus de la ligne (`useRowArmed`, `flushSync` sur `pointerenter` pour qu'elles soient là dans la frame où les boutons apparaissent). Les boutons restent montés avec leur taille fixe et leur `aria-label`. **Pas de virtualisation** : toutes les lignes restent dans le DOM (Cmd+F, Shift+clic, glisser-déposer, impression inchangés). | `src/components/TaskActions.tsx`, `src/components/TaskRow.tsx`, `src/hooks/useRowArmed.ts`, `src/domain/colors.ts` |

Écartés volontairement :
- `content-visibility` (déjà essayé puis retiré : empêchait parfois d'atteindre le bas de la liste).
- Virtualisation : trop d'interactions touchées, hors budget.
- Enregistrement dnd-kit en O(n²) (`DroppableContainersMap` recopiée à chaque ligne, ~18 ms à ×1 sur 770 lignes) : interne à la bibliothèque.
- `segSlider` (`querySelectorAll` global + lecture de layout à chaque mutation de classe) : coût faible mesuré, non touché.

## 2. Mesures

Banc : build de production (React prod, non minifié pour les profils), Chromium headless Playwright, compte démo gonflé à ~3 000 tâches / 47 projets (1 000 dans « Home »). « ×4 » = CPU ralenti 4× (portable moyen). Médiane de 3 passes. Scripts dans `REVIEW-2.40-perf/scripts/`, résultats bruts dans `before.json` / `a6.json`.

| Mesure | Avant ×1 | Après ×1 | Avant ×4 | Après ×4 |
|---|---|---|---|---|
| Clic sidebar → surlignage (Someday) | 407 ms | 34 ms | 1 512 ms | 56 ms |
| Clic sidebar → surlignage (pire vue, Upcoming) | 311 ms | 36 ms | 1 133 ms | 109 ms |
| Clic → liste affichée (Someday, ~770 lignes) | 407 ms | 247 ms | 1 512 ms | 839 ms |
| Ouvrir le projet de 1 000 tâches | 386 ms | 208 ms | 1 403 ms | 688 ms |
| … plus longue tâche bloquante | 306 ms | 75 ms | 1 119 ms | 310 ms |
| Éléments DOM sur ce projet | 44 405 | 22 251 | | |
| `q` → composer visible | 216 ms | 55 ms | 742 ms | 140 ms |
| `/` → recherche | 165 ms | 30 ms | 529 ms | 61 ms |
| `?` → raccourcis | 199 ms | 26 ms | 675 ms | 83 ms |
| Clic → tâche ouverte | 208 ms | 64 ms | 752 ms | 191 ms |
| Frappe dans le composer, par touche (médiane) | 57 ms | 7 ms | 178 ms | 8 ms |

Cibles des issues : #365 « longue tâche < 200 ms à ×1 » atteinte (75 ms). #366 « < 16 ms par touche à ×1 » atteinte (7 ms). #367 « Q, clic, /, ? < 100 ms à ×1 » atteinte (26 à 64 ms). #514 « surlignage immédiat » atteint. Le premier caractère tapé reste plus lent (pire cas 53 ms à ×1, 98 ms à ×4).

Attention aux mesures : les valeurs « avant » varient de ±15 % d'une série à l'autre (machine partagée). Le « surlignage » est mesuré au rAF qui suit la mutation `aria-current` ; la « liste » quand le titre de la nouvelle page et ses lignes sont présents.

## 3. Vérifications faites

- Typage (`tsc -b`), lint (`eslint .`), 1 124 tests unitaires : OK.
- Styles calculés et positions de **chaque élément** des dialogues identiques dans et hors de `.app` (composer, composer compact, tâche en fenêtre, en panneau, compacte, recherche, raccourcis, Insights, et sur téléphone composer, tâche, navigation) : 0 différence.
- Géométrie des lignes (`.task`, `.ttitle`, `.meta`, `.trow-actions`, boutons, `.drag`) identique avant/après sur 10 vues (Week, Today, Month, Someday, Upcoming, Inbox, 2 projets, Matrix, Review) × 3 configurations (bureau, bureau compact, téléphone), au repos et au survol, avec le même nombre d'icônes visibles au survol : 0 différence.
- Rendus React comptés (build instrumenté) : le rendu urgent d'un clic sidebar ne rend plus que `Sidebar` ; ouvrir composer, recherche ou tâche ne re-rend plus aucune ligne.
- Comptage Today / Someday expliqué (section 5).
- e2e Playwright, build de production : voir section 4.

## 4. Tests e2e

Nouveau fichier `e2e/performance-2.40.spec.ts` : dialogue rendu dans `body`, aucune mutation du nœud texte du textarea pendant la frappe (et annulation native), icônes absentes avant survol puis présentes sans déplacement, icônes présentes sur une ligne atteinte au clavier (J), surlignage sidebar puis page, ouverture de tâche sans perte de lignes.

Modifiés :
- `e2e/demo.ts` `go()` attend `data-route` (la page est dessinée un instant après le changement d'adresse).
- `e2e/composer-alignment-356.spec.ts` lit les deux boîtes dans la même frame : ce test échouait déjà sur `main` 3 fois sur 10 sous charge (feuille en cours d'animation).

Constat de stabilité avant correction des tests (10 répétitions, 8 workers) : `composer-alignment-356` 3/10 échecs sur `main`, 4/10 sur la branche ; `release-2.4` favourite star 1/10 sur `main`, 3/10 sur la branche (comptage des cartes avant que la page soit dessinée).

Résultats du run complet après corrections :
- Build de production (`npx playwright test`) : **468 passés, 0 échec** (165 ignorés, réservés au mode dev).
- Mode dev (`PLAYWRIGHT_DEV=1`, inclut `performance-large`) : 616 passés, 14 échecs au premier passage, dus à une interruption réseau de la machine (`ERR_NETWORK_IO_SUSPENDED`, serveur Vite muet). Relancés : 12 passent. Les 2 restants échouent **à l'identique sur `main`** (non liés à cette release) : `performance-regressions.spec.ts:63` (Escape pendant le chargement de l'éditeur de description) et `release-2.21.spec.ts:126` (#336, liste des nouveautés vide).

## 5. Écarts de compteurs Enhanced / Todoist (données réelles du 28/11/2026)

- **Today 47 vs 48** : Todoist compte « Créer le ticket Redmine : publication anticipée du palmarès », sous-tâche de « Vérifier le souci d'affichage du palmarès… », les deux prévues aujourd'hui. Enhanced l'imbrique sous son parent (comportement voulu, #1, `datedRoots` dans `src/store/selectors.ts`) et compte les lignes. Pas un bug.
- **Someday 703 vs 730 (« no date »)** : 27 = 17 sous-tâches sans date affichées sous leur parent (14 sous « Digital cleaning », 3 sous « Daily shutdown and review ») + 10 tâches sans date avec `@week` ou `@thismonth` (dans Anytime this week / this month). Le compteur Someday compte `rootItems` hors `week`/`thismonth` (`Sidebar.tsx`, `somedayItems`). Pas un bug.

## 6. Points à vérifier en priorité par la revue

1. **Portal des dialogues** : tout code qui supposerait qu'un `.overlay` est dans `.app` (sélecteurs `.app …`, `closest('.app')`). Recherche faite : seul `useSelectionBlocks` observe `.app`, ce qui allège son travail. Pile des dialogues : un dialogue ouvert après un autre est maintenant après lui dans le DOM (au-dessus à z-index égal), alors qu'avant l'ordre était celui du JSX.
2. **Textarea non contrôlé** : IME / touches mortes (é, ç), coller multi-lignes, Cmd+Z, insertion d'un jeton depuis le sélecteur (`choose`), brouillon restauré, titre dans la tâche ouverte et navigation ↑/↓ entre tâches. Non testé manuellement avec un IME réel.
3. **Rendu différé** : pendant le rendu, l'ancienne page reste visible et cliquable. Raccourcis clavier (J/K, E, Suppr) pressés dans cet intervalle s'appliquent à l'ancienne page ; `addTask` (Q) prend le placement de la page affichée.
4. **Icônes au survol** : `flushSync` dans un écouteur natif `pointerenter` ; aucun avertissement console vu dans l'e2e. Sur téléphone, la ligne est armée au `pointerdown` avant le glissement. Sous-tâches de la tâche ouverte (`fullMore`) et calendrier (`contextOnly`) armés d'emblée.
5. `colorInk` : cache non borné, mais clé = nom de couleur Todoist × thème.

## 7. Changelog

Une entrée 🎨 « Performance refinements » / « Performances affinées » en 2.40.0 (EN et FR), version portée à 2.40.0 (`package.json`, `package-lock.json`, `src/app-info.ts`). La règle « chaque release contient quelque chose de visible » n'est pas respectée : release volontairement 100 % performance.

## 8. Reproduire les mesures

Les scripts attendent d'être dans `node_modules/.perf/` (ils importent `vite` et `@playwright/test`) et contiennent le chemin du dossier de travail de la session d'origine : adapter `SP` dans `build.sh` et `compare.sh`.

```
cp REVIEW-2.40-perf/scripts/* node_modules/.perf/
node_modules/.perf/build.sh after          # build mesurable (store exposé, React prod)
node node_modules/.perf/measure.mjs <dist> after 1,4 3 > after.json
```

## 9. Corrections après la première revue

- Lint : variable `checkbox` inutilisée supprimée dans `e2e/composer-alignment-356.spec.ts` ; scripts de ce dossier marqués `eslint-disable`. `npm run lint` passe.
- Raccourcis pendant une navigation (#514) : `useKeyboard` reçoit `navigating()` (vrai entre le clic et l'affichage de la nouvelle page, mis à jour dans un `useLayoutEffect` de `AppShell`). Pendant ce temps, seules les touches `g` (et sa suite), `q`, `/` et `?` répondent. Test ajouté dans `e2e/performance-2.40.spec.ts` (chargement de ReviewView retardé, J puis E, la tâche reste ouverte), vérifié en échec sans le garde-fou.
- Test #336 (`e2e/release-2.21.spec.ts`) : attend la première entrée avant de compter.
- Changelog : « no longer lag » / « sans latence » remplacés par « are more responsive » / « est plus réactif ».
- Validation : lint OK, typage OK, 1 124 tests unitaires, Playwright production 469 passés, 0 échec.

## 10. Corrections après la deuxième revue

- Le garde-fou de navigation ne fait plus `preventDefault()` : pendant le chargement, `useKeyboard` rend la main au navigateur pour toutes les touches qu'il ne traite pas avant le garde-fou. `Tab`, `Entrée` et `Espace` gardent leur comportement natif sur la barre latérale.
- La séquence `g` (et `q`, `/`, `?`) est traitée avant le garde-fou et avant les touches de liste : `g` puis `J` ne place plus le curseur sur l'ancienne liste. Effet de bord : après `g`, une touche qui n'est pas une destination (flèche, J, K, Échap) annule simplement le préfixe au lieu d'agir sur la liste.
- Test à chargement retardé étendu : `J` puis `E`, `g` puis `J`, `Tab`, `Entrée` (vers Someday) et `Espace` (vers Inbox). Vérifié en échec sur la version précédente (sur `g` puis `J`, et sur `Tab`).
- Validation : lint sans erreur ni avertissement, typage, 1 124 tests unitaires, budget du bundle (388,7 kB sur 390), Playwright production 469 passés, 0 échec.
