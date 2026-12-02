# Changelog

Toutes les évolutions notables de **Task** sont regroupées ici, par version publiée (les notes détaillées de chaque release restent disponibles sur [GitHub Releases](https://github.com/Thefirstalpha/Task/releases)).

## [Non publié]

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
