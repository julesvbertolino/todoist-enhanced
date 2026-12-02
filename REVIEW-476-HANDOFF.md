# Todoist Enhanced — revue indépendante du correctif #476 (rapport de passation)

Dépôt : `/Users/julesbertolino/Documents/Codex/2026-11-13/no/work/todoist-enhanced`
Base : commit `e657344` (HEAD local ; l'issue cite `e65734447a79…`) + modifications locales non commitées + fichiers non suivis.
Rien n'a été commité, poussé ni publié. Aucun appel à un vrai compte Todoist ni à GitHub en écriture.
Ce fichier est un document de passation : ne pas le commiter.

## 1. Résumé

- Le correctif de l'auteur est solide dans l'ensemble (file d'attente durable, baux IndexedDB, pause 429 partagée, journal de préférences).
- J'ai trouvé et corrigé 5 défauts de code, 1 oubli de changelog et plusieurs tests e2e cassés par le correctif.
- Vérifié automatiquement : 1089 tests unitaires, typage, lint, build, 579 tests e2e Playwright (mode dev).
- NON fait : reproduction de l'incident réel (Todoist officiel + Enhanced). Cause initiale toujours non démontrée. Les tests simulés ne prouvent pas que l'incident réel est résolu.

## 2. Défauts corrigés (par moi)

| # | Gravité | Défaut | Correction | Test |
|---|---|---|---|---|
| 1 | Haute | `INVALID_SYNC_TOKEN` (400) sur une écriture traité comme refus définitif : modifications annulées et supprimées de la file | `src/api/commands.ts` : renvoi du lot une fois avec `sync_token: '*'` ; si refusé aussi, la commande reste en file (ni échec ni livrée) | `src/api/review476-commands.test.ts` |
| 2 | Moyenne | Le délai de 20 s démarrait avant l'attente du tour réseau : une requête derrière un upload (120 s) ou une autre fenêtre devenait `TimeoutError` (« hors ligne ») sans être partie | `src/api/client.ts` : attente du tour plafonnée à 90 s (`QUEUE_WAIT_MS`), délai de requête démarré dans le tour, à l'envoi | `src/api/review476.test.ts` |
| 3 | Moyenne | Commande reportée (429 par commande ou 5xx) : une commande suivante du même lot nommant son id temporaire était refusée puis supprimée | `commands.ts` : fonction `dependsOn`, la dépendante est reportée avec la commande dont elle dépend | `review476-commands.test.ts` |
| 4 | Basse | Clé de cache de `fetchCompleted` à la milliseconde : « jusqu'à maintenant » ne partageait jamais rien (8 requêtes au lieu de 4) | `src/api/completed.ts` : clé arrondie à 10 s (durée du cache) | `src/api/review476-shared.test.ts` |
| 5 | Basse | `ensurePreferencesTask` : attente de verrou expirée (Web Locks ou bail) = rejet de promesse non géré | `src/store/preferences.ts` : erreur absorbée (journal et marque « dirty » conservés, prochaine synchro réessaie) | aucun test dédié |

Corrections annexes :
- `CHANGELOG.md` / `CHANGELOG.fr.md` : ajout de l'entrée « Simpler project icons / Des icônes de projet plus simples » (la suppression de l'indicateur de progression, visible, n'était pas annoncée). 2.33.0 contient maintenant 6 entrées (le brief parlait de 4 ; l'entrée « sous-tâches récurrentes » vient du commit #473 non publié, et « sync » est la 6e).
- Tests e2e cassés par la base passée en version 2 : `e2e/hire-note.spec.ts`, `e2e/release-2.5.spec.ts`, `e2e/release-1.20.spec.ts` ouvraient `indexedDB.open('todoist-enhancements', 1)` → `VersionError`. Version retirée.
- `e2e/release-1.19.spec.ts` (#154) : une page d'étiquette vide n'a plus la ligne `.sectionadd`, remplacée par `.project-empty-cta` (choix de design de l'auteur) ; test mis à jour.
- `e2e/release-1.20.spec.ts` : 44 relectures d'estimation passent maintenant l'une après l'autre (pause de 100 ms entre requêtes) ; timeout de l'assertion porté à 20 s. Coût réel : une opération groupée de N relectures prend au moins N × 100 ms.

## 3. Risques restants (non corrigés), à traiter par priorité

1. **Montée IndexedDB v1 → v2 (important avant sortie)** : un onglet ou la fenêtre Quick Add du wrapper desktop avec l'ancien code (pas de gestionnaire `blocking`) bloque la migration. `openDatabase` attend 15 s puis échoue ; chaque appel suivant réessaie et réattend ; les écritures échouent (« stockage indisponible ») ; au lancement `readQueue` non protégé peut mener à l'écran de connexion malgré un jeton. Déduit de la lecture du code (`src/db/database.ts`, `src/db/idb.ts`), non reproduit. Piste : stocker les baux dans le magasin `prefs` existant (clés `lease:<nom>`, à exclure de `clearSession` et `clearAll`), sans monter la version ; adapter `settleQueue` (transaction sur `queue`, `snapshot`, `prefs`) et le test e2e « upgrades an existing version-one database ». Alternative : mettre en cache l'échec d'ouverture quelques dizaines de secondes.
2. **Renvoi d'un `item_add` après acquittement perdu** : on ignore si Todoist renvoie `temp_id_mapping` pour un UUID déjà traité. Sinon les commandes suivantes sur l'id temporaire échouent (et seraient refusées définitivement). Le mapping n'est persisté que si `settleQueue` aboutit (réécriture des commandes restantes) ; si `settleQueue` échoue (bail perdu), il est perdu. À vérifier avec un compte de test.
3. **Préférences multi-appareils** : aucun verrou commun ; à ma connaissance l'API n'offre pas d'écriture conditionnelle sur un commentaire (non vérifié dans la doc). La lecture-fusion-écriture sous verrou réduit la fenêtre sans la supprimer. Piste : relecture après écriture et re-fusion depuis le journal si le commentaire distant a changé.
4. **Journal des préférences** (`appendPreferenceChange`) : entrées jamais purgées si l'écriture n'aboutit pas ; chaque ajout fait un `getAll()` du magasin `prefs`. Piste : coalescer les entrées consécutives d'une même fenêtre.
5. **Priorité et débit** : les Web Locks sont servis dans l'ordre d'arrivée entre fenêtres ; la priorité n'existe qu'au sein d'une fenêtre. Un upload long ou une lecture lente retarde les écritures des autres fenêtres. Débit global ≈ 10 requêtes/s.
6. **Mineurs** : `connect()` appelle `cancelPendingSessionWork()` et abandonne les suppressions en attente d'annulation (`src/store/sync.ts`, `src/store/helpers.ts`) ; `chunk()` dans `commands.ts` est quadratique ; `mergePreferenceChanges` sérialise tout le snapshot (`enqueue`) ; le cache d'historique (10 s) ignore les changements venus d'un autre appareil ; `classify` range une erreur d'acquittement manquant dans « unknown ».
7. **Lancement des e2e** : `npm run e2e` (build de production) échoue sur 2 tests de `e2e/empty-476.spec.ts` car `window.__store` n'existe qu'en dev. Utiliser `npm run e2e:release` ou `PLAYWRIGHT_DEV=1`.

## 4. Correspondance avec les critères de #476

Légende : V = corrigé et vérifié (tests simulés ou e2e Chromium) ; C = corrigé mais non vérifié (lecture du code ou test partiel) ; T = à faire.

| Critère | Statut |
|---|---|
| Sidebar : 0 lecture d'historique, icônes/couleurs conservées | V (`e2e/project-progress-395.spec.ts`) ; sidebar repliée, mobile, Quick Add : T |
| Historique explicite (Show completed, Insights, Logbook, review, calendrier) dédupliqué et annulable | C (cache et vol partagé, `sharedRead.ts`) ; clé de cache corrigée par moi ; `WorkspaceView`, `useProjectCompletedCount` passent par `fetchCompleted` |
| Budget agrégé (historique + filtres + espaces + estimations + fenêtres) | C |
| 429 (corps, en-tête numérique et date HTTP), pause entre fenêtres, 429 en milieu de vidage | V unitaire ; rechargement pendant la pause : T |
| Hors ligne, délai, 5xx, authentification, curseur invalide | V unitaire (curseur invalide en écriture : corrigé par moi) ; 5xx : C |
| Ordre dans la vraie IndexedDB, ids temporaires, plus de 100 commandes | V (`e2e/sync-476-idb.spec.ts`, tests unitaires) |
| Acquittements absents, partiels, mal formés | V unitaire ; comportement serveur sur doublon d'UUID : T |
| Intentions en attente visibles après une lecture | V unitaire (`queuedIntent.test.ts`) |
| Taille encodée, non ASCII, commande trop grande | V unitaire |
| Quota, accès refusé, perte de stockage | C ; quota et accès refusé : T |
| Plantage entre réponse, mapping, snapshot, retrait de la file | V partiel (e2e bail volé, migration v1 → v2) |
| Déconnexion ou changement de compte, minuteries, suppressions différées, snapshot tardif | V (tests de l'auteur) ; exception `connect()` (risque 6) |
| Un seul expéditeur entre fenêtres, repli sans Web Locks, bail volé ou expiré | V Chromium ; suspension réelle d'une fenêtre, Safari : T |
| Déconnexion avec travail non envoyé (conservation + confirmation) | C (`clearSession`, `useSafeDisconnect`) |
| Réparation des récurrences (restauration refusée dans un HTTP 200, coupures à chaque étape) | C ; coupures à chaque étape : T |
| Préférences : création concurrente, changements disjoints, hors ligne, ordre inverse | V partiel (journal, fusion à trois versions, e2e) ; deux appareils : voir risque 3 |
| Pagination (curseur répété, aucune progression), annulation, OAuth, upload | V unitaire ; attente du verrou OAuth bornée à 20 s ; upload via le client commun (120 s, sans retry) ; en conditions réelles : T |
| Diagnostics sans tâche ni jeton | C (liste blanche dans `syncLog.ts`) ; test d'export de bout en bout : T |
| Vues vides (Inbox, étiquette, filtre sans bouton, Today, semaine, mois, projet, Someday) | V (`e2e/empty-476.spec.ts`) ; modes tableau et calendrier, sections vides, filtres d'affichage : T |
| 20 couleurs, taille des pastilles, 3 lignes d'icônes et défilement | 20 couleurs : V ; le reste : T |
| Deadline gratuite/Pro à chaque point d'entrée, édition, erreurs Todoist, style de l'icône | V pour le composer ; autres points d'entrée, édition de tâche existante, erreurs : T |
| Changelog : entrées, traductions, illustration | V (test d'alignement des illustrations, longueurs) ; entrée de suppression de la progression ajoutée |
| Reproduction de l'incident avec l'application officielle Todoist | T — exige un compte de test et l'accord de Jules-Valentin |
| Diagnostic réel du premier échec (type de runtime, version du wrapper, nombre/âge des projets, « Copy details ») | T — à demander à l'utilisateur concerné |
| macOS : Todoist seul / Enhanced seul / les deux, 15 min, veille/réveil | T |

## 5. Commandes et résultats (état actuel)

```bash
npx vitest run                          # 116 fichiers, 1089 tests réussis
npm run typecheck                       # réussi
npm run lint                            # réussi
npm run build                           # réussi
PLAYWRIGHT_DEV=1 npx playwright test    # 579 réussis, 3 ignorés, code de sortie 0 (6,8 min)
```

- Premier passage e2e complet (avant mes corrections de tests) : 33 échecs. 24 : `VersionError` base v1 ; 1 : page d'étiquette vide ; 1 : timeout des 44 estimations ; 6 : instables sous charge (réussis seuls).
- Sur une copie propre du commit de base, 6 des tests qui échouaient passent, donc les échecs venaient bien du correctif (hors les 6 instables).
- Fichiers que j'ai modifiés : `src/api/client.ts`, `src/api/commands.ts`, `src/api/completed.ts`, `src/store/preferences.ts`, `CHANGELOG.md`, `CHANGELOG.fr.md`, `e2e/hire-note.spec.ts`, `e2e/release-2.5.spec.ts`, `e2e/release-1.20.spec.ts`, `e2e/release-1.19.spec.ts` ; ajoutés : `src/api/review476.test.ts`, `src/api/review476-commands.test.ts`, `src/api/review476-shared.test.ts`.

## 6. Suite proposée

1. Décider du risque 1 (migration IndexedDB) avant toute sortie.
2. Avec un compte de test et l'accord de Jules-Valentin : doublon d'UUID (risque 2), puis reproduction de l'incident (Todoist officiel et Enhanced, OAuth et jeton, 15 min, veille/réveil), en relevant le « Copy details » au premier échec.
3. Compléter les T de la section 4 (modes tableau et calendrier, défilement des icônes, autres entrées de la deadline, sidebar repliée et mobile).
4. Traiter les risques 3 à 6 selon la priorité retenue.
5. Règles GitHub du projet : pas de branche, push, commentaire ni fermeture d'issue sans validation explicite de Jules-Valentin.

## 7. Deuxième passage (après la reprise par ChatGPT)

Bug signalé : « Task composer > cliquer sur la date, le menu s'ouvre, on tape, et sa position bouge ».
- Cause prouvée (mesure Playwright, fenêtre 1280×720) : dans `src/components/DateField.tsx`, le côté (dessous/dessus) était recalculé à chaque changement de taille. Quand le menu ne tenait d'aucun côté, `top` était bloqué à 8 px, donc le menu recouvrait le champ et son bord bas bougeait à chaque suggestion (hauteur 383 → 478 → 417 px). Le composer, centré, changeait aussi de hauteur en cours de saisie, et le menu ne suivait pas le champ.
- Correction : côté choisi une seule fois à l'ouverture (le plus spacieux si aucun ne convient) ; bord tourné vers le champ fixé (`top` ou `bottom`) ; `maxHeight` avec défilement interne ; suivi du champ à chaque image tant que le menu est ouvert.
- Test : `e2e/composer-date-position.spec.ts` (4 hauteurs de fenêtre : pas de recouvrement, même côté, écart au champ constant).
- Non reproduit « avant » dans le test lui-même (sondage manuel uniquement). D'autres menus (`AnchoredPanel`) calculent aussi leur côté à chaque mesure : même risque possible, non vérifié.

Vérification des ajouts de ChatGPT :
- Baux dans le magasin `prefs` (clés `lease:`), base laissée en version 1 : relu, conforme à la recommandation (exclusions dans `clearSession` et `clearAll` présentes). Migration supprimée, donc le risque n° 1 est levé.
- Suppressions en attente conservées avant `connect()` : relu (`enqueue` pour l'ancien propriétaire avant `cancelPendingSessionWork`). Non testé par moi en e2e.
- Création confirmée sans correspondance d'identifiant : reste en attente (`commands.ts`). RISQUE NOUVEAU : si Todoist répond « ok » sans `temp_id_mapping` sur un renvoi du même UUID (cas que je soupçonnais), la commande reste bloquée et repartira à chaque synchronisation sans jamais aboutir. À tester avec un compte de test ; sinon prévoir une sortie (réconciliation par relecture, ou limite d'essais avec message visible).
- Risques 3 à 6 de la section 3 : inchangés.

Résultats exacts (état actuel) :
- `npx vitest run` : 116 fichiers, 1093 tests réussis.
- `npm run typecheck`, `npm run lint`, `npm run build` : réussis.
- `PLAYWRIGHT_DEV=1 npx playwright test` : 584 réussis, 3 ignorés, code de sortie 0 (7,4 min).
- Rien n'est commité ni poussé.

## 8. Troisième passage

- Compte de test (« Demo account », jetable) : un renvoi du même UUID après `item_add` rend `ok` ET le même `temp_id_mapping` (risque 2 non reproduit, testé juste après la création seulement). Un `sync_token` bidon sur une écriture rend 200 avec synchronisation complète, sans 400 (le correctif n° 1 est donc défensif pour les écritures ; lecture non testée). `resource_types=[]` rend 503. Tâche de test supprimée.
- Menu de couleurs du titre de projet (`v2.css`, `.ptitle-icons .swatches`) : les pastilles remplissent maintenant toute la largeur (`justify-content: space-between`, 22 px).
- Changelog : entrée « Choose an icon and a colour » illustrée par le vrai sélecteur (`projectColours`, `ChangelogPreview.tsx`, clé `2.33.0:1`). Entrée « Simpler project icons » reformulée : la suppression vient de bugs de synchronisation.
- Piège corrigé : la maquette ne doit pas porter la classe `.popover` (le dialogue la prend pour un menu ouvert et ignore Échap ; test `fixes-1.16`).
- Budget du bundle principal : le correctif l'avait fait passer à 419 kB (budget 380) ; `ChangelogPreview` est chargé à la demande depuis `WhatsNew.tsx` → 379,6 kB, à 0,4 kB du budget (la base : 378,6 kB). Marge quasi nulle.
- Résultats : 1093 tests unitaires, typage, lint, build ; e2e complet 583 réussis, 1 échec intermittent (`placement-search-418`, passe 8/8 seul, sur le correctif comme sur la base), 3 ignorés.
