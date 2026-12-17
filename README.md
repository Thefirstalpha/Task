<p align="center">
  <img src="docs/assets/banner.svg" alt="Task — poste de commandement personnel" width="100%" />
</p>

<h1 align="center">Task</h1>

<p align="center">
  <strong>Un poste de commandement personnel pour vos projets, notes de réunion, tâches et e-mails.</strong><br />
  Application de bureau Electron, locale et chiffrée, avec une IA à votre main — et validation humaine de chaque action proposée.
</p>

<p align="center">
  <a href="https://github.com/Thefirstalpha/Task/actions/workflows/ci.yml"><img src="https://github.com/Thefirstalpha/Task/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/Thefirstalpha/Task/actions/workflows/release.yml"><img src="https://github.com/Thefirstalpha/Task/actions/workflows/release.yml/badge.svg" alt="Build et release" /></a>
  <a href="https://github.com/Thefirstalpha/Task/releases/latest"><img src="https://img.shields.io/github/v/release/Thefirstalpha/Task" alt="Dernière version" /></a>
  <a href="https://sonarcloud.io/summary/new_code?id=Thefirstalpha_Task"><img src="https://sonarcloud.io/api/project_badges/measure?project=Thefirstalpha_Task&metric=alert_status" alt="SonarCloud Quality Gate" /></a>
  <a href="https://sonarcloud.io/project/security_hotspots?id=Thefirstalpha_Task"><img src="https://sonarcloud.io/api/project_badges/measure?project=Thefirstalpha_Task&metric=security_rating" alt="SonarCloud Security Rating" /></a>
  <a href="./trivy.yaml"><img src="https://img.shields.io/badge/security-Trivy-1904DA?logo=trivy&logoColor=white" alt="Trivy" /></a>
  <img src="https://img.shields.io/badge/plateforme-Windows-0078D4" alt="Plateforme : Windows" />
  <img src="https://img.shields.io/badge/Electron-45-47848F" alt="Electron 45" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6" alt="TypeScript strict" />
</p>

---

## Sommaire

- [Pourquoi Task](#pourquoi-task)
- [Fonctionnalités](#fonctionnalités)
- [Démarrage rapide](#démarrage-rapide)
- [Plateformes](#plateformes)
- [Développement](#développement)
- [Qualité et sécurité](#qualité-et-sécurité)
- [Documentation](#documentation)

## Pourquoi Task

Le travail se disperse entre Outlook, Teams, OneNote, Planner et les échanges oraux. Task réunit au même endroit ce qui compte : les projets, les faits datés, les notes de réunion, les tâches — y compris celles qui n'appartiennent à aucun projet — et les points transverses qui les traversent.

Les données restent sur votre machine, dans une base **SQLCipher** déverrouillée par `safeStorage` (DPAPI sous Windows). Quand une IA est configurée, rien ne part sans un geste explicite, et chaque proposition de l'IA est **relue et validée** avant d'être enregistrée.

## Fonctionnalités

| Domaine                      | Ce que vous pouvez faire                                                                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Projets et transverses**   | Suivre des projets, des tâches et notes hors projet, et des axes transverses croisés (ex. « Sécurité »).                                                                                         |
| **Ingestion**                | Glisser-déposer ou coller un e-mail Outlook, un document Word, une présentation PowerPoint, un PDF, une image, un `.xlsx` ou un `.csv`. Les tableaux copiés depuis Excel gardent leurs colonnes. |
| **Tri par l'IA**             | Extraction des faits datés et des actions attendues de vous, découpage des sujets mélangés, rattachement à un projet — toujours soumis à validation.                                             |
| **Historique unifié**        | Frise chronologique par projet : événements datés, notes de réunion et tâches terminées, avec retour à la source.                                                                                |
| **Planification**            | Vue Kanban triable et vue liste globale. Heure limite optionnelle (« avant midi »), retards calculés à l'heure près.                                                                             |
| **Rappels intelligents**     | Rappels horaires sur les tâches à finir vite. L'IA choisit les plus urgentes ; rien ne s'affiche pendant un partage d'écran Teams.                                                               |
| **Notes et documentation**   | Éditeur Riche ↔ Markdown, tableaux, liens cliquables, documentation hiérarchique avec historique des versions.                                                                                   |
| **Reformatage par l'IA**     | Reformater une note ou un fait consigné avec le contexte du projet — proposition relue en diff, jamais enregistrée d'office.                                                                     |
| **Briefing quotidien**       | Synthèse du jour générée à l'ouverture, et consultation des briefings précédents.                                                                                                                |
| **Bulle IA**                 | Pilotage en langage naturel (« j'ai terminé ceci, clôture la tâche et note l'avancement ») avec aperçu des actions.                                                                              |
| **Suivi de consommation IA** | Tokens et coût estimé, par jour, par mois, par fonctionnalité et par modèle.                                                                                                                     |
| **Recherche**                | Recherche plein texte (SQLite FTS5) sur projets, notes, tâches, sources et documentation.                                                                                                        |

## Démarrage rapide

### Option 1 — Installer la version Windows

1. Ouvrez la [dernière release](https://github.com/Thefirstalpha/Task/releases/latest).
2. Téléchargez `Task-Setup-<version>.exe` et lancez-le.
3. Lancez **Task** depuis le menu Démarrer.

### Option 2 — Lancer depuis les sources

Prérequis : **Node.js ≥ 24.12** et **npm ≥ 12.2** (la politique de sécurité du dépôt l'exige, voir `.npmrc`).

```bash
git clone https://github.com/Thefirstalpha/Task.git
cd Task
npm install
npm run build   # produit la version dans out/
npm run start   # lance l'application
```

Pour le développement avec rechargement à chaud, utilisez `npm run dev` à la place des deux dernières commandes.

### Option 3 — Raccourci Windows

Depuis la racine du dépôt, après l'installation des dépendances :

```powershell
# Raccourci sur le Bureau : reconstruit l'application seulement si les sources ont changé, puis la lance
powershell -ExecutionPolicy Bypass -File scripts\windows\create-shortcuts.ps1

# Ajoute aussi le lancement au démarrage de Windows
powershell -ExecutionPolicy Bypass -File scripts\windows\create-shortcuts.ps1 -Startup
```

Le raccourci réduit la console pendant que l'application tourne, et l'icône est celle de Task.

## Plateformes

| Plateforme                | Installation                            | Statut                 |
| ------------------------- | --------------------------------------- | ---------------------- |
| **Windows 10 / 11 (x64)** | Installeur `.exe` ou depuis les sources | Plateforme principale. |
| **macOS**                 | Depuis les sources                      | Non publiée à ce jour. |
| **Linux**                 | Depuis les sources                      | Non publiée à ce jour. |

Certaines fonctions sont propres à Windows aujourd'hui : détection du partage d'écran Teams, aide `apiKeyHelper` en PowerShell, et déverrouillage par la session Windows.

## Développement

```bash
npm run dev          # application avec rechargement à chaud
npm run build        # build de production dans out/
npm run start       # lance le dernier build
npm run check        # types + lint + format + tests unitaires
npm run test:e2e     # build de production + tests de bout en bout (Playwright)
npm run size         # budgets de poids du bundle renderer
npm run hooks:install  # active le hook Git pre-commit (lance npm run check)
npm run dist:win     # produit l'installeur Windows dans release/
```

Les conventions de contribution, l'architecture et les décisions sont dans `docs/`.

## Qualité et sécurité

- **Vérifications automatiques** : types stricts, lint, formatage et tests unitaires passent par `npm run check` (lancé avant chaque commit par le hook `pre-commit`) ; les tests de bout en bout (`npm run test:e2e`) et les budgets de poids du bundle (`npm run size`) se lancent à part.
- **Chaîne d'approvisionnement** : `.npmrc` avec délai minimal de publication (7 jours), scripts d'installation bloqués par défaut, aucune dépendance Git ou distante, versions exactes.
- **Sécurité Electron** : `sandbox`, `contextIsolation`, pas de `nodeIntegration`, CSP stricte, protocole privé `app://`, fuses Electron verrouillés (pas de `RunAsNode`, intégrité de `app.asar` vérifiée), aucun `innerHTML` sur du contenu externe, liens ouverts dans le navigateur système uniquement sur clic et en HTTPS.
- **Données** : base SQLCipher chiffrée ; les clés et jetons IA sont chiffrés par `safeStorage` ; le journal de consommation IA ne conserve que des compteurs, jamais les prompts ni les réponses. Les copies locales des pièces jointes ne sont pas encore chiffrées (voir [pistes d'amélioration](docs/projet/ameliorations.md)).

Le détail est dans [docs/architecture/securite.md](docs/architecture/securite.md).

## Documentation

- [Index de la documentation](docs/README.md)
- [Vision du projet](docs/projet/vision.md) · [Catalogue des fonctionnalités](docs/projet/fonctionnalites.md) · [Implémentation](docs/projet/implementation.md)
- [Architecture](docs/architecture/vue-ensemble.md) · [Sécurité](docs/architecture/securite.md) · [Modèle de données](docs/architecture/modele-de-donnees.md) · [Ingestion & IA](docs/architecture/ingestion-ia.md) · [Décisions (ADR)](docs/architecture/decisions.md)
- [Système de design « Vice Sunset »](docs/design/systeme-de-design.md)

---

<p align="center"><sub>Usage personnel et privé. Identité visuelle « Vice Sunset ».</sub></p>
