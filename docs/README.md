# Documentation de Task

Ce dossier rassemble la documentation de cadrage, de conception et de planification de **Task**. Chaque document est vivant : il est mis à jour à chaque lot implémenté.

## Projet

| Document                                                   | Contenu                                                                            |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [Vision](projet/vision.md)                                 | Problème résolu, principes directeurs, périmètre, non-objectifs, glossaire métier. |
| [Catalogue des fonctionnalités](projet/fonctionnalites.md) | Ensemble des fonctionnalités de l'application avec identifiant, origine et statut. |
| [Implémentation finale](projet/implementation.md)          | Synthèse de l'architecture livrée, des modules implémentés et de l'outillage CI.   |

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
