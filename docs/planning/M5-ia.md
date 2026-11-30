# M5 — Moteur IA, `apiKeyHelper` & découpage assisté

> **Statut : ✅ Livré**
> Taille : XL · Dépend de : M4

## Objectif

Connecter un fournisseur compatible **Anthropic Messages API** (Claude ou passerelle d'entreprise) ou **Google Gemini (`generateContent`)**, avec authentification au choix par **token chiffré** (DPAPI) ou **`apiKeyHelper` PowerShell**, pour analyser les sources ingérées : découpage multi-sujets (`splits[]`), rattachement à un projet existant / proposition de nouveau projet / transverse autonome, extraction d'actions attendues et clôture proposée de tâches lors d'un e-mail de réponse — toujours via une **file de validation humaine obligatoire**.

## Périmètre

- Schéma SQLCipher v3 (`schema-v3.ts`) : table `source_analysis` conservant les propositions IA en attente de validation humaine.
- Configuration sécurisée dans le process `main` (`src/main/ai/`) :
  - `config-store.ts` : chiffrement du token et de la commande `apiKeyHelper` via `safeStorage`, validation HTTPS stricte (HTTP toléré uniquement sur boucle locale) ;
  - `api-key-helper.ts` : lecture explicite de `~/.claude/settings.json` (`apiKeyHelper` + `ANTHROPIC_BASE_URL`) sans exécution implicite, et exécution PowerShell (`-NoProfile -NonInteractive`, timeout 10 s, zéro journalisation) ;
  - `client.ts` : client API Messages (`x-api-key` + `Authorization: Bearer`, `redirect: 'error'`) ;
  - `proposal.ts` : prompt borné avec neutralisation des balises `<source>`/`<contexte>` et rapprochement strict sur les identifiants réels ;
  - `service.ts` : orchestration déclenchée uniquement sur action explicite et si l'IA est activée (`enabled` + `ready`).
- Interface **Paramètres IA** (`AiSettingsCard.tsx`) et indicateur dans la barre d'état (`StatusBar.tsx`).
- File de validation humaine dans la **Boîte d'ingestion** (`AiReviewCard.tsx`) : lancer l'analyse, ajuster ou décocher chaque sujet, créer un nouveau projet ou clôturer des tâches ouvertes dans la même transaction (`commitSourceManual`).

## Plan d'action

- [x] Définir les contrats partagés IA (`src/shared/ai/`), les canaux IPC et le schéma SQLite v3 (`schema-v3.ts`, `analysis.ts`). `Socle`
- [x] Implémenter `config-store.ts`, `api-key-helper.ts`, `client.ts`, `proposal.ts` et `service.ts` dans `src/main/ai/`. `Besoin`
- [x] Étendre `commitSourceManual` pour la création de nouveau projet et la clôture atomique de tâches (`closed_by_event_id`). `Besoin`
- [x] Construire `AiSettingsCard.tsx`, `StatusBar.tsx` (état IA) et `AiReviewCard.tsx` (file de validation humaine). `Besoin`
- [x] Tests unitaires (`api-key-helper.test.ts`, `client.test.ts`, `proposal.test.ts`, `sources.test.ts`, `AiReviewCard.test.tsx`) et test E2E Playwright complet M5. `Socle`
