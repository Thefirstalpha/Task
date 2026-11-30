# M0 — Fondations

> **Statut : ✅ Livré et vérifié** (25/11/2026 — Windows 11).
> Taille : M · Dépend de : —

## Objectif

Poser le socle technique et visuel de **Task** sous Windows : application Electron durcie, interface React + TypeScript strict habillée du thème **« Vice Sunset »** repris de Fluxo, navigation squelette des futures vues, chaîne de qualité automatisée (`typecheck`, `lint`, `format`, tests unitaires et E2E).

## Périmètre

- Configuration projet (`package.json`, `electron.vite.config.ts`, `tsconfig.*`, ESLint, Prettier, Vitest, Playwright).
- Process `main` sécurisé : `sandbox`, `contextIsolation`, protocole `app://task/`, CSP stricte, durcissement navigation/permissions, logs locaux expurgés, préférences JSON atomiques, persistance taille/position fenêtre.
- Preload minimal typé (`window.task`) et handlers IPC validés par `zod`.
- Coque React « Vice Sunset » : barre de titre intégrée 40 px, barre latérale gauche (Cockpit, Boîte d'ingestion, Planification, Projets, Transverses, Notes, Paramètres), barre d'état 24 px, changement de thème Système / Clair / Sombre sans flash (`nativeTheme`), polices locales (`Inter Variable`, `Bebas Neue`), pages d'attente propres et page Paramètres fonctionnelle (thème, protection capture d'écran, infos app).
- Tests unitaires (sécurité, préférences, état fenêtre, tokens « Vice Sunset », composants) et tests E2E Playwright (protocole `app://task/`, CSP, isolation, rejet IPC invalide, thème persistant, persistance fenêtre).

## Hors périmètre M0

- Base de données SQLCipher et CRUD Projets / Transverses (M1).
- Éditeur de notes Riche ↔ Markdown et historique (M2).
- Tableau Kanban / liste globale (M3).
- Parseurs Outlook / collage universel (M4) et client IA / `apiKeyHelper` (M5).

## Plan d'action

### Lot A — Socle projet & outillage

- [x] Initialiser `package.json` (politique `.npmrc` respectée, `devEngines`, dépendances exactes : Electron, electron-vite, React 19, TypeScript 6, Tailwind CSS 4, `lucide-react`, `zod`, `zustand`, `wouter`, `@fontsource-variable/inter`, `@fontsource/bebas-neue`, Vitest, ESLint, Prettier, Playwright). `Socle`
- [x] Configurer `tsconfig.json` (node, web, tests, e2e), `eslint.config.mjs` (frontières `main` / `preload` / `renderer` / `shared` + interdiction `innerHTML`/`dangerouslySetInnerHTML`/`eval`), `electron.vite.config.ts`, `vitest.config.mts`, `playwright.config.ts`. `Socle`
- [x] Vérifier `npm install` sous politique `.npmrc` stricte (`npm >= 12`, `allowScripts`, `min-release-age=7` — 0 vulnérabilité) et génération de l'icône `build/icon.png`. `Socle`

### Lot B — Process `main` sécurisé & preload

- [x] Implémenter le protocole privé `app://task/` (`src/main/protocol.ts`) avec contrôle des chemins et types MIME en liste blanche. `Socle`
- [x] Implémenter la CSP stricte et le durcissement navigation/permissions (`src/main/security/`). `Socle`
- [x] Créer la fenêtre principale (`src/main/window.ts`) avec `WINDOW_CHROME` aligné sur le thème résolu (zéro flash), persistance taille/position (`window-state`), menu minimal et instance unique. `Socle`
- [x] Ajouter le store de préférences atomique (`src/main/settings/`) et le journal local expurgé (`src/main/logger/`). `Socle`
- [x] Exposer l'API preload minimale `window.task` (`src/preload/`) et les handlers IPC validés par `zod` (`src/main/ipc/`, `src/shared/`). `Socle`

### Lot C — Interface « Vice Sunset » & navigation squelette

- [x] Importer les tokens CSS `--tk-*` (« Vice Sunset » clair/sombre) et polices WOFF2 locales (`latin` + `latin-ext`), avec test d'alignement `WINDOW_CHROME` ↔ `tokens.css`. `Besoin`
- [x] Créer les composants UI de base (`Button`, `Card`, `Badge`, `PageHeader`, `SegmentedControl`, `Switch`, `ErrorBoundary`) et le logotype/icône `Task` (`build/icon.svg`, `Logo.tsx`). `Besoin`
- [x] Construire la coque (`TitleBar`, `Sidebar`, `StatusBar`), la page **Paramètres** (thème Système/Clair/Sombre, protection d'écran, infos runtime) et les vues squelettes des futures sections (Cockpit, Ingestion, Planification, Projets, Transverses, Notes). `Besoin`
- [x] Mettre en place le dictionnaire typé (`src/renderer/src/i18n/fr.ts`) pour éviter tout texte en dur. `Socle`

### Lot D — Tests & validation

- [x] Tests unitaires Vitest : sécurité (CSP, chemins, URL), préférences, état fenêtre, masquage logs, schémas, tokens CSS, composants UI (`12` fichiers, `30` tests). `Socle`
- [x] Tests E2E Playwright sur build de production (`npm run build`) : démarrage fenêtre, protocole `app://task/`, blocage script/réseau par CSP, isolation `window.task`, rejet IPC invalide, persistance thème et fenêtre, journalisation expurgée, blocage `window.open` (`8/8`). `Socle`
- [x] `npm run check` (`typecheck`, `lint`, `format:check`, `test`), `npm run test:e2e` et `npm run size` verts sur Windows. `Socle`

## Vérifications réalisées (25/11/2026)

| Contrôle               | Résultat                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | ✅ 0 erreur (node, web, tests, e2e)                                                            |
| `npm run lint`         | ✅ 0 erreur                                                                                    |
| `npm run format:check` | ✅ conforme Prettier                                                                           |
| `npm test`             | ✅ 12 fichiers, 30/30 tests                                                                    |
| `npm run test:e2e`     | ✅ 8/8 tests Playwright sur build de production                                                |
| `npm run size`         | ✅ JS initial `250.84 Ko` (≤ 300 Ko), chunk `SettingsPage` `4.89 Ko`, CSS `21.66 Ko` (≤ 40 Ko) |

## Vérifications réalisées (25/11/2026)

| Contrôle               | Résultat                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `npm run typecheck`    | ✅ 0 erreur (node, web, tests, e2e)                                                            |
| `npm run lint`         | ✅ 0 erreur                                                                                    |
| `npm run format:check` | ✅ conforme Prettier                                                                           |
| `npm test`             | ✅ 12 fichiers, 30/30 tests                                                                    |
| `npm run test:e2e`     | ✅ 8/8 tests Playwright sur build de production                                                |
| `npm run size`         | ✅ JS initial `250.84 Ko` (≤ 300 Ko), chunk `SettingsPage` `4.89 Ko`, CSS `21.66 Ko` (≤ 40 Ko) |

## Critères d'acceptation

- [x] La build de production démarre sans flash de thème et passe l'ensemble des tests E2E Playwright.
- [x] Renderer isolé, protocole `app://task/`, CSP stricte et IPC `zod` vérifiés par tests unitaires et E2E.
- [x] Identité visuelle « Vice Sunset » fidèle à Fluxo (clair et sombre).
- [x] Tous les contrôles (`typecheck`, `lint`, `format:check`, `test`, `test:e2e`, `size`) passent sans erreur.
