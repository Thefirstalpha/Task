# Changelog

Toutes les évolutions notables de **Task** sont regroupées ici, par version publiée (les notes détaillées de chaque release restent disponibles sur [GitHub Releases](https://github.com/Thefirstalpha/Task/releases)).

## [Non publié]

- Tâches : suivi par commentaires datés et motif de fermeture optionnel ; correction de l'ajout d'une propriété depuis le détail d'une tâche.
- IA : contexte de travail (page « Mon contexte ») joint à tous les appels ; journal de diagnostic des appels ; titres de rappels sans préfixe « Rappel » redondant ; le texte « ce qui est transmis » indique désormais si les images sont envoyées, selon le réglage.
- Documentation : lecture par défaut, propositions IA non tronquées et diff des mises à jour proposées.
- Markdown : listes imbriquées (rendu, éditeur riche, aller-retour).
- Ingestion : import des présentations PowerPoint `.pptx` ; la date d'un e-mail suit le jour local et non UTC (un mail reçu à 00 h 30 n'est plus daté de la veille).
- Dialogues : brouillons conservés et fermeture robuste à la sélection de texte ; navigation sans paramètres qui vide la query de l'URL.
- Sécurité : fuses Electron verrouillés sur l'application installée (ADR-037) ; `cross-spawn` forcé en 7.1.2 ; audit npm complet bloquant sur « critical » en CI.
- Release : tag poussé après le build et le scan, jeton limité, actions épinglées par SHA (ADR-036).

## [1.18.0] — 2026-12-04

- Métadonnées : propriétés typées libres sur les projets et les tâches, visibles ou cachées, lues et proposées par l'IA.

## [1.17.0] — 2026-12-04

- IA : historique des discussions de la bulle (reprise, consultation, suppression).

## [1.16.0] — 2026-12-04

- Historique : faits consignés en Markdown (réunion orale, décision, échange Teams…).

## [1.15.0] — 2026-12-04

- Rappels programmés à une heure précise ou répétés (intervalle, quotidien, jours ouvrés, hebdomadaire).
- Interface : le champ heure de la fiche tâche ne sort plus du cadre.

## [1.14.0] — 2026-12-04

- IA : validation en deux boutons (« Valider » avec post-actions sur la documentation, les tâches et les projets, ou « Valider sans post-action ») et modification de tâches existantes.

## [1.13.0] — 2026-12-04

- IA : relance manuelle de l'analyse d'une source déjà classée, limitée à ce qui manque.

## [1.12.0] — 2026-12-04

- IA : fiche d'extraction structurée pour chaque source (type de document, tableaux, éléments typés, personnes, dates).

## [1.11.0] — 2026-12-04

- IA : accès de l'assistant aux sources complètes (lecture par morceaux des sources, pièces jointes et événements).

## [1.10.0] — 2026-12-02

- Workflow CI GitHub Actions (`.github/workflows/ci.yml`) : vérifications TypeScript/ESLint/Prettier, couverture Vitest, **SonarCloud**, **Trivy** (`vuln,misconfig,secret` + scan de l'installeur Windows en release), **Gitleaks** et `npm audit`.
- Réglages : avertissement lorsque la détection du partage d'écran Teams est à l'état « inconnu ».
- IA : prompt dédié au reformatage des faits consignés (`kind: 'fact'`).
- IA : compression/redimensionnement progressif des images dépassant 5 Mo avant envoi au fournisseur.
- Consommation IA : purge du journal dans la fenêtre de suivi (tout effacer ou conserver les N derniers mois).
- Ajout de `CONTRIBUTING.md` et consolidation de ce `CHANGELOG.md`.

## [1.9.0] — 2026-12-02

- Ingestion : conservation des tableaux collés depuis Excel, import `.xlsx` et `.csv`, analyse d'images activable sur option, reformatage des notes et faits par l'IA avec relecture en diff.

## [1.8.0] — 2026-12-02

- Tâches : heure limite optionnelle sur les tâches et rappels horaires intelligents (avec suspension pendant un partage d'écran Teams).

## [1.7.1] — 2026-12-02

- Interface : affichage fiable de la version du paquet dans la barre d'état quel que soit le mode de lancement.

## [1.7.0] — 2026-12-02

- IA : briefing quotidien à l'ouverture, historique des briefings et suivi local de la consommation (tokens et coût estimé).

## [1.6.0] — 2026-12-02

- Documentation et assistant : documentation structurée par projet avec historique des révisions, et panneau assistant IA latéral.

## [1.5.0] — 2026-12-01

- Assistant IA : bulle IA, recherche plein texte FTS5 et palette de commandes (`Ctrl+K`).

## [1.4.0] — 2026-12-01

- IA multi-fournisseurs : prise en charge de Google (Gemini) en complément d'Anthropic / passerelles compatibles.

## [1.0.0] – [1.3.3] — 2026-11-30

- Socle initial : base SQLCipher chiffrée (DPAPI Windows), projets, axes transverses, notes Riche/Markdown, planification Kanban & liste, ingestion `.eml`/`.msg`/Word/PDF/images, et pipeline de release automatique Windows.
