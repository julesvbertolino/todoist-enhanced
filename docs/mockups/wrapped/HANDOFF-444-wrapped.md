# Handoff · #444 Wrapped (récap trimestriel / annuel)

Ticket : https://github.com/julesvbertolino/todoist-enhanced/issues/444
Branche locale au moment du handoff : `release/2.44.0` (rien n'est codé, aucune branche créée pour #444).
Phase : **conception / maquettes**. Ne pas coder tant que le design n'est pas validé (règle du projet).

## Fichiers
- `docs/mockups/wrapped/explorations-5-variantes-v2.html` : point de départ (base « 01 Atomisée »).
- `docs/mockups/wrapped/v3-atomisee.html` : récap complet jouable (FR/EN, accents, clair/sombre, bureau/mobile) + états **chargement** et **erreur** (validés par Jules : « très bien »).
- `docs/mockups/wrapped/v4-pistes.html` : 1re série de 5 pistes par slide (retours ci-dessous).
- `docs/mockups/wrapped/v5-pistes.html` : **version en cours**, 5 pistes affinées × 13 slides + déclenchement (4 formes × 5 vues) + réglages. C'est ici que Jules doit choisir.

## Décisions prises
- Cadence : **trimestre + année** (l'annuel remplace le T4 en janvier, jamais deux récaps au même lancement).
- Réglages : section « Récaps », 2 interrupteurs (trimestre, année), **actifs par défaut**. Déjà ajouté à l'issue #444 (section « Settings (decided) »).
- Jamais affiché au même lancement que What's New.
- « Plus tard » = revient une fois au lancement suivant ; toujours revoyable depuis le Dashboard (carte « Wrapped »).
- Format français des nombres : `11 089`, `+18 %` (via `Intl`, helper `src/lib/intl.ts`).
- Texte en accent : `--accent-dark` (lisible même en ambre). Fond accent : `--accent`.
- Slide « série / streak » : **supprimée**.
- Priorités : parler d'**importance** (P1+P2), pas d'urgence ; **une seule barre**.
- Titres sur une ligne quand possible ; pas de « Votre récap Todoist » en ouverture : en gros « Juillet → septembre », T3 2026 en sous-titre.
- Résumé final : bento partageable, centre « Todoist Enhanced · Wrapped · période ».

## Règle de mouvement (demandée par Jules)
- 3 courbes : sortie expo (entrées), ressort léger (élément héros seulement), ease-in-out (transformations).
- **Tout le graphique apparaît ensemble avec un micro-décalage, puis l'élément gagnant prend l'accent quand le titre le nomme.**
- Texte et graphique avancent ensemble (ex. projets : part grise → nom du projet → part colorée → autres parts).
- Rythme « / » du brief = un temps (~650 ms) ; v5 ralentie de ~25 %.

## Retours de Jules sur la v4 (qui ont produit la v5)
- 1 : 1B (mois qui défilent) très intéressant, idée 1C (frise de l'année) sympa ; A, D, E non.
- 2 : 2A (odomètre) bien mais doit s'arrêter **de droite à gauche** ; 2C bonne idée mais « tout ou rien » (pas de case partielle) ; B, D, E non.
- 3 : 3A balance pas mal ; 3C barres OK mais sans partie rouge ambiguë ; 3D trop lourd (données de plusieurs trimestres) ; 3E manque de visuel. **Tester les cas stable et baisse.**
- 4 : 4A (pile de cartes) très bien mais un peu fouillis ; 4B bien, à tester à 6 / 15 tâches par jour ; heatmap probablement inutile.
- 5 : 5B et 5D aimés (5D manquait de repères) ; 5A sympa mais ne couvrait qu'un mois.
- 6 / 7 : titre doit s'animer ; barres ensemble puis le gagnant devient rouge. Heure : moments de la journée (matin %…) en **légende**, lecture de l'heure exacte, survol.
- 8 : 8A génial ; 8B légende bizarre ; 8C cassé.
- 9 : 9A bien mais trop rapide, légende plus claire ; 9B (drapeaux) sympa.
- 10 (résumé) : A trop « mockup », fouillis ; B oui ; E ne se lançait pas (corrigé en v5).
- Déclenchement : image rouge de la modale moche mais la carte « image » sympa ; modale ressemble trop à What's New ? ; carte en coin faisait « mockup IA » ; demander le bandeau en haut.

## En attente de Jules (prochaine étape)
1. Choisir **une lettre par slide** dans `v5-pistes.html` (1 à 13 ; 10 étiquettes, 11 karma, 12 autres idées sont optionnelles).
2. Choisir la **forme d'annonce** : modale / carte en coin / bandeau (+ carte Dashboard dans tous les cas). Recommandation : bandeau ou carte en coin + Dashboard.
3. Ensuite : produire la maquette finale unique (desktop + mobile, clair/sombre, états vide / chargement / erreur / compte léger / sous le seuil), puis seulement l'inventaire du code impacté avant de coder.

## Points ouverts / à vérifier
- **Karma** : l'API Todoist ne donne qu'un historique court ; pour un trimestre il faudrait stocker le karma en début de période.
- Slides « plus vieille tâche » et « délai moyen » : nécessitent la date de création des tâches terminées (à vérifier dans l'API).
- Profondeur de l'historique des tâches terminées selon le plan Todoist (déjà notée dans l'issue).
- Seuils : < 5 tâches = pas de récap ; < 30 = version allégée (sans jour/heure/record/priorités). À confirmer.
- **Ajout au design system à valider** : token `--on-accent` (texte sur aplat d'accent, sombre pour l'ambre). Il est utilisé dans le code avec `#fff` en repli mais **jamais défini** → bug existant : texte blanc sur jaune pour les boutons principaux en accent ambre (hors #444, à traiter à part).
- Partage en image : hors périmètre du ticket, candidat pour un ticket de suite.

## Repères dans le code (pour la future implémentation)
- Accents et tokens : `src/styles/app.css` (presets `[data-accent=…]`, `--accent`, `--accent-dark`, `--accent-soft`).
- Formats : `src/lib/intl.ts` (`intlNumber`, `intlDate`).
- Modale What's New : `src/components/overlays/WhatsNew.tsx` + `whatsnew.css` (cadre `.sheet`, `src/styles/app.css:1085`).
- Bandeau à réutiliser : `src/components/SurveyBanner.tsx` (styles `src/styles/polish.css:645`).
- Dashboard (bento de cartes) : `src/components/DashboardCards.tsx`, `src/domain/dashboard.ts`.
- Barre de karma existante : `src/styles/v2.css:76-84`.

## Règles de travail de Jules à respecter
- Maquette avant code, desktop + mobile, états clés ; réutiliser exclusivement le design system.
- Avant de toucher un élément existant : lister toutes ses occurrences et effets de bord.
- Aucune action GitHub (branche, push, issue, commentaire) sans validation explicite.
- Partir de la version GitHub à jour ; changelog toujours soumis dans la conversation.
- Rédaction en son nom : skill `voix-julesbertolino`.
