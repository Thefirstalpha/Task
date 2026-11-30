# Task

> **Statut : jalons [M0](docs/planning/M0-fondations.md), [M1](docs/planning/M1-base-projets.md), [M2](docs/planning/M2-notes-historique.md), [M3](docs/planning/M3-planification.md), [M4](docs/planning/M4-ingestion.md), [M5](docs/planning/M5-ia.md) et [M6](docs/planning/M6-assistant-fts.md) livrés.**

**Poste de commandement personnel pour vos projets, notes de réunion, tâches transverses et e-mails.** Application de bureau privée sous Windows (Electron + React), locale et chiffrée par session Windows, conçue pour réunir au même endroit ce qui est dispersé entre Outlook, Microsoft Teams, OneNote, Planner et les échanges oraux.

## Fonctionnalités clés

1. **Un espace unifié par projet et pour le transverse** : suivi par projets, tâches/notes autonomes hors projet (ex. _« répondre au mail de Yannick »_) et axes transverses croisés (ex. _« Sécurité »_).
2. **Ingestion universelle & IA (Outlook, Teams, fichiers, images)** : glisser-déposer d'un e-mail Outlook ou copier-coller universel (texte, document, PDF, image/capture). L'IA extrait les faits datés et les **actions attendues de votre part**, **découpe (split)** le contenu multi-sujets, met à jour un projet lors d'un mail de réponse (et propose de clôturer les tâches associées), ou permet un classement manuel si le sujet est ambigu. **Validation humaine systématique.**
3. **Historique unifié par projet** : frise chronologique mêlant événements datés issus des échanges, notes de réunion et tâches terminées.
4. **Planification & notes** : vue **Kanban** (triable par priorité, date, importance) + **vue liste globale**, et éditeur de notes visuel avec **bascule fluide vers/depuis le Markdown**.
5. **Bulle IA & briefing quotidien** : chat d'actions en langage naturel (ex. _« j'ai terminé ceci, mets à jour le projet et clôture la tâche »_) et résumé quotidien des tâches du jour et points d'attention.
6. **Identité visuelle « Vice Sunset »** : reprise fidèle du thème de couleur et des principes d'ergonomie de Fluxo (fonds neutres clair/sombre façon éditeur de code, accents néon réservés aux cadres, titres, boutons et repères).

## Stack cible

- **Bureau & rendu** : Electron, React, TypeScript strict, Tailwind CSS 4, `electron-vite` (cible Windows).
- **Stockage** : SQLite chiffré (SQLCipher) déverrouillé automatiquement par la session Windows (`safeStorage` / DPAPI) + recherche plein texte FTS5.
- **IA** : fournisseur configurable (token / clé API ou `apiKeyHelper` pour Claude).
- **Chaîne d'approvisionnement** : politique stricte `.npmrc` (`npm >= 12`, scripts d'installation bloqués par défaut, `min-release-age=7`).

## Démarrer (développement)

Prérequis : **Node.js ≥ 24.12** et **npm ≥ 12.2** (politique de sécurité `.npmrc`).

```bash
npm install      # installe les dépendances (scripts tiers bloqués, binaire Electron installé explicitement)
npm run dev      # lance l'application avec rechargement à chaud
npm run check    # types + lint + format + tests unitaires
npm run test:e2e # build de production + tests de bout en bout (Playwright)
npm run size     # vérifie les budgets de poids du bundle renderer
```

## Documentation

- [Index de la documentation](docs/README.md)
- [Vision du projet](docs/projet/vision.md) · [Catalogue des fonctionnalités](docs/projet/fonctionnalites.md)
- [Feuille de route](docs/planning/README.md) · [M0 — Fondations](docs/planning/M0-fondations.md) · [Questions ouvertes](docs/planning/questions-ouvertes.md)
- [Architecture — vue d'ensemble](docs/architecture/vue-ensemble.md) · [Sécurité](docs/architecture/securite.md) · [Modèle de données](docs/architecture/modele-de-donnees.md) · [Ingestion & IA](docs/architecture/ingestion-ia.md) · [Décisions (ADR)](docs/architecture/decisions.md)
- [Système de design « Vice Sunset »](docs/design/systeme-de-design.md)
