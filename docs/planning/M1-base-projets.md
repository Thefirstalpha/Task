# M1 — Base chiffrée, projets & transverses

> **Statut : ✅ Livré et vérifié** (25/11/2026 — Windows 11).
> Taille : M · Dépend de : M0

## Objectif

Mettre en place le stockage local chiffré par la session Windows (SQLCipher dans un `utilityProcess`), la gestion complète des **projets**, des **axes transverses multi-projets**, des **tâches autonomes hors projet**, ainsi que la sauvegarde et l'export complet des données.

## Périmètre

- `better-sqlite3-multiple-ciphers` (SQLCipher 4) dans un `utilityProcess` isolé (`src/data/`), piloté par un client RPC typé sur `MessagePort` (`src/main/data/data-service.ts`).
- Clé aléatoire 256 bits enveloppée via `electron.safeStorage` (DPAPI Windows) pour déverrouiller la base automatiquement dans la session Windows (`ADR-006`).
- Migrations transactionnelles (`schema-v1.ts`) : tables `meta`, `project`, `transverse_topic`, `project_transverse`, `project_event`, `project_event_transverse`, `note`, `note_transverse`, `task`, `task_transverse`, `task_checklist_item`.
- Contrat de domaine typé (`src/shared/workspace/`) : méthodes RPC/IPC validées par `zod` côté main et côté service de données.
- Export complet en clair (JSON + Markdown via boîte de dialogue système) et sauvegarde vérifiée du coffre chiffré (`VACUUM INTO`).
- Interface **Projets** (`/projects`, `/projects/:id`), **Transverse** (`/transverse`), **Cockpit** (`/`) et carte **Base chiffrée & sauvegardes** dans **Paramètres**.

## Plan d'action

### Lot A — Service de données SQLCipher & clé Windows

- [x] Ajouter `better-sqlite3-multiple-ciphers` (en `dependencies`, `allowScripts: false`) et `@tanstack/react-query` (`devDependencies`), plus entrée `data-service` dans `electron.vite.config.ts`. `Socle`
- [x] Implémenter l'ouverture SQLCipher (`src/data/db/connection.ts`), les migrations (`src/data/db/migrations.ts`, `schema-v1.ts`), le serveur RPC (`src/data/rpc.ts`, `src/data/server.ts`) et le gestionnaire de coffre (`src/data/vault.ts`). `Besoin`
- [x] Implémenter côté `main` : `electronSecureStorage()` (`safeStorage` DPAPI), `DataServiceClient` (`utilityProcess` + `MessagePort`) et `VaultManager` (déverrouillage automatique au démarrage, verrouillage propre à la fermeture). `Besoin`
- [x] Ajouter sauvegarde SQLCipher (`VACUUM INTO`) et export complet JSON / Markdown via boîtes de dialogue `main`. `Socle`

### Lot B — Projets, axes transverses & tâches autonomes

- [x] Définir le contrat partagé `src/shared/workspace/` (`model.ts`, `schemas.ts`, `api.ts`, `palette.ts`) et les canaux IPC dédiés (`window.task.workspace`, `window.task.vault`). `Besoin`
- [x] Implémenter les dépôts SQLite typés (`src/data/workspace/`) : CRUD Projets (avec `code`, `aliases`, `status`, `color`, axes transverses liés), CRUD Axes transverses (`TransverseTopic`), CRUD Tâches (`project_id` nullable pour les tâches autonomes). `Besoin`
- [x] Construire l'UI **Projets** (liste filtrable par statut, création/édition avec alias et sélecteur de couleur Vice Sunset) et **Transverse** (tâches autonomes hors projet + gestion des axes transverses et vue croisée). `Besoin`

### Lot C — Tests

- [x] Tests unitaires Vitest : chiffrement SQLCipher (ouverture, rejet mauvaise clé, intégrité), `VaultManager`, CRUD projets / transverses / tâches autonomes, export. `Socle`
- [x] Tests E2E Playwright : démarrage du service de données isolé, création d'un projet et d'une tâche transverse persistés entre deux redémarrages, vérification d'absence de texte en clair sur disque. `Socle`

## Critères d'acceptation

- [x] La base `.sqlite` est illisible sans la clé protégée par `safeStorage` et s'ouvre automatiquement dans la session Windows.
- [x] Projets, axes transverses et tâches autonomes persistent et sont manipulables via IPC validé.
- [x] L'export complet et la sauvegarde produisent des fichiers valides.
