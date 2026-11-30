# M6 — Bulle IA, briefing quotidien, FTS5 & packaging Windows

> **Statut : ✅ Livré**
> Taille : L · Dépend de : M2, M3, M5

## Objectif

Compléter le copilote quotidien de **Task** : bulle IA conversationnelle avec plan d'actions validable, briefing quotidien IA mis en cache, recherche plein texte SQLite `FTS5` instantanée via palette `Ctrl+K` et configuration de packaging Windows.

## Périmètre

- Schéma SQLCipher v4 (`schema-v4.ts`) : table `daily_briefing` et table virtuelle `FTS5` `search_index` maintenue par déclencheurs sur projets, événements, notes, tâches et sources.
- Recherche plein texte (`search.ts`, `workspaceSearch`) et palette de commandes globale `Ctrl+K` (`CommandPaletteDialog.tsx`, `TitleBar.tsx`).
- Bulle IA conversationnelle (`AiChatBubble.tsx`, `assistant.ts`, `aiChatApply`) : génération d'un plan d'actions vérifié (`add_project_event`, `complete_task`, `create_task`, `create_note`) appliqué en transaction atomique uniquement après validation humaine.
- Briefing quotidien IA (`CockpitPage.tsx`, `briefingGet`, `briefingSave`, `generateDailyBriefing`) avec mise en cache journalière.
- Configuration de packaging Windows (`electron-builder.yml` NSIS + portable x64, `better-sqlite3-multiple-ciphers` décompressé hors ASAR).

## Plan d'action

- [x] Ajouter `schema-v4.ts` (`daily_briefing` + `search_index` FTS5 + triggers), `search.ts` et `assistant.ts`. `Socle`
- [x] Étendre `AiService` (`planChatAction`, `generateDailyBriefing`), les contrats IPC et le preload. `Besoin`
- [x] Construire `CommandPaletteDialog.tsx` (`Ctrl+K`), `AiChatBubble.tsx` et la carte **Briefing quotidien IA** dans `CockpitPage.tsx`. `Besoin`
- [x] Ajouter `electron-builder.yml` pour le packaging Windows. `Socle`
- [x] Tests unitaires (FTS5, `aiChatApply`, `assistant.ts`) et test E2E Playwright M6 complet. `Socle`
