# Documentation de Task

Ce dossier rassemble la documentation de cadrage, de conception et de planification de **Task**. Chaque document est vivant : il est mis à jour à chaque lot implémenté.

## Projet

| Document                                                   | Contenu                                                                            |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [Vision](projet/vision.md)                                 | Problème résolu, principes directeurs, périmètre, non-objectifs, glossaire métier. |
| [Catalogue des fonctionnalités](projet/fonctionnalites.md) | Ensemble des fonctionnalités prévues avec identifiant, origine, jalon et statut.   |

## Planification

| Document                                                      | Contenu                                                                   |
| ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [Feuille de route](planning/README.md)                        | Découpage par jalons (`M0` → `M6`), dépendances et versions cibles.       |
| [M0 — Fondations](planning/M0-fondations.md)                  | Socle Electron, React et design « Vice Sunset » (livré).                  |
| [M1 — Base & projets](planning/M1-base-projets.md)            | Base SQLCipher Windows, projets, transverses et tâches autonomes.         |
| [M2 — Notes & historique](planning/M2-notes-historique.md)    | Éditeur Riche ↔ Markdown, notes de réunion et frise d'historique unifiée. |
| [M3 — Planification](planning/M3-planification.md)            | Tableau Kanban triable, sous-tâches et vue liste globale.                 |
| [M4 — Ingestion universelle](planning/M4-ingestion.md)        | Drop Outlook / collage universel, parseurs isolés et copies locales.      |
| [M5 — Moteur IA](planning/M5-ia.md)                           | Config IA (`token` / `apiKeyHelper`), découpage multi-sujets, revue.      |
| [M6 — Bulle IA, briefing & FTS](planning/M6-assistant-fts.md) | Bulle d'actions validables, briefing quotidien, FTS5, `Ctrl+K`, Windows.  |
| [Questions ouvertes](planning/questions-ouvertes.md)          | Décisions structurantes à trancher (aucune actuellement).                 |

## Architecture & design

| Document                                               | Contenu                                                                                 |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| [Vue d'ensemble](architecture/vue-ensemble.md)         | Stack Electron + React, processus, frontières de confiance, arborescence cible.         |
| [Sécurité](architecture/securite.md)                   | Chiffrement session Windows, `apiKeyHelper`, assainissement des contenus, `.npmrc`.     |
| [Modèle de données](architecture/modele-de-donnees.md) | Entités cibles (projets, transverses, sources, événements, notes, tâches, briefing).    |
| [Ingestion & IA](architecture/ingestion-ia.md)         | Pipeline glisser-déposer / collage universel, découpage multi-sujets, bulle IA, résumé. |
| [Décisions d'architecture](architecture/decisions.md)  | Journal des choix actés (`ADR-001` à `ADR-010`) et de leurs conséquences.               |
| [Système de design](design/systeme-de-design.md)       | Thème « Vice Sunset » hérité de Fluxo, tokens `--tk-*`, typographie, vues Task.         |

## Conventions

- **Statuts** : ✅ fait · 🟡 en cours / partiel · ⬜ à faire · 💭 à l'étude.
- **Origine** : `Besoin` (exprimé par l'utilisateur) · `Proposition` (suggestion complémentaire) · `Socle` (prérequis technique ou sécurité).
- **Taille** (complexité relative) : S · M · L · XL.
