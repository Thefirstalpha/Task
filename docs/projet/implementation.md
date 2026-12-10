# Implémentation finale de Task

Ce document décrit l'architecture et les fonctionnalités effectivement livrées dans la version actuelle de **Task** (application de bureau Windows sous Electron + React + TypeScript strict).

---

## 1. Architecture multi-processus

Le build `electron-vite` produit cinq points d'entrée distincts :

| Processus / point d'entrée | Rôle                                                                                           | Emplacement principal |
| -------------------------- | ---------------------------------------------------------------------------------------------- | --------------------- |
| `main`                     | Fenêtre, cycle de vie Electron, protocole `app://`, IPC validés (`zod`), coffre-fort, appel IA | `src/main/`           |
| `preload`                  | Pont minimal typé (`window.task`) exposé au renderer isolé                                     | `src/preload/`        |
| `renderer`                 | Interface React 19 + Tailwind CSS 4 + Zustand + TanStack Query, thème « Vice Sunset »          | `src/renderer/src/`   |
| `data-service`             | Processus dédié à SQLite / SQLCipher (`better-sqlite3-multiple-ciphers`), migrations et FTS5   | `src/data/`           |
| `ingestion-parser`         | Processus isolé pour l'extraction `.msg`, `.eml`, `.docx`, `.pptx`, `.pdf`, HTML et images     | `src/ingestion/`      |

---

## 2. Sécurité & stockage local

- **Isolation Electron** : `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, protocole privé `app://`, CSP stricte (`src/main/security/csp.ts`), durcissement des URL et chemins (`src/main/security/url.ts`, `paths.ts`).
- **Base de données chiffrée** : SQLite chiffré par SQLCipher (`better-sqlite3-multiple-ciphers`), clé générée et chiffrée par la session Windows via `safeStorage` / DPAPI (`src/main/vault/vault-manager.ts`, `secure-storage.ts`).
- **Recherche plein texte** : index FTS5 côté `data-service` (`src/data/workspace/search.ts`) accessible depuis la palette de commandes (`Ctrl+K`).
- **Journaux expurgés** : masquage des tokens et clés API dans les logs (`src/main/logger/redact.ts`).
- **Journal de diagnostic** ([ADR-033](../architecture/decisions.md)) : chaque appel IA trace fournisseur, modèle, tailles, durée, tokens et motif d'arrêt, avec un avertissement si la réponse est tronquée (`src/main/ai/client.ts`). Tout échec IA est journalisé avec l'opération, le motif et le détail, et une sortie rejetée indique pourquoi : JSON illisible, ou chemins des champs non conformes (`src/main/ai/service.ts`). Les couches IPC (`src/main/ipc/handle.ts`) et service de données (`src/data/server.ts`) tracent les entrées rejetées (chemins et règles via `src/shared/zod-issues.ts`), les résultats en échec, les appels lents et les refus.
- **Chaîne d'approvisionnement** : politique `.npmrc` stricte (`min-release-age=7`, `strict-allow-scripts=true`, `allow-git=none`, `allow-remote=none`, `engine-strict=true`).

---

## 3. Modules fonctionnels livrés

### Cockpit & briefing quotidien

- Vue d'accueil (`src/renderer/src/features/cockpit/CockpitPage.tsx`) regroupant les tâches du jour, les échéances, les alertes et le **briefing quotidien généré par l'IA**.
- **Ouverture de l'application** : si l'IA est configurée, le briefing du jour est généré une seule fois par session (`AppShell.tsx`, `generateBriefing({ force: false })`), et ne l'est pas s'il existe déjà. Les briefings précédents restent consultables dans le cockpit (sélecteur de date, `briefingsList` puis `briefingGet { date }`, lecture seule) — [ADR-018](../architecture/decisions.md).
- **Heure limite des tâches** : `due_time` optionnel à côté de `due_date` (`TaskDialog`, `PlanningPage`, écrans de validation de l'inbox). Le retard est calculé à l'heure près (`isDuePast`, `src/shared/dates.ts`) avec une horloge rafraîchie toutes les 30 s, et les propositions IA (bulle, ingestion) peuvent la renseigner — [ADR-020](../architecture/decisions.md).
- **Rappels de tâches** (`src/main/reminders/`) : un tick par heure locale (jamais au démarrage) tant que l'application est ouverte. Les règles dures (`reminder-rules.ts`) sélectionnent les candidats et fixent la criticité (urgente + proche ou en retard) ; l'IA (`planReminders`) choisit au plus 3 tâches et rédige les messages, avec repli local. Pendant un partage Teams (détecté par le titre de la barre de contrôle de partage), rien ne s'affiche ; sans information fiable, seules les tâches critiques s'affichent. Un clic sur la notification ouvre la tâche dans le planning — [ADR-021](../architecture/decisions.md).
- **Rappels programmés** (`scheduled_reminder`, `src/main/reminders/scheduled.ts`, `ScheduledRemindersCard.tsx`) : à une date-heure locale précise, une fois ou répétés (intervalle, quotidien, jours ouvrés, hebdomadaire, avec date de fin). Créés depuis la carte du Cockpit ou par la bulle IA (`create_reminder`, `delete_reminder`, heure locale et rappels actifs dans son contexte ; un préfixe « Rappel : » redondant est retiré du titre proposé, la notification l'indiquant déjà). Vérifiés toutes les 30 s et au démarrage, indépendamment du réglage des rappels horaires ; différés pendant un partage Teams ; un rappel manqué s'affiche à la réouverture, signalé « en retard » — [ADR-029](../architecture/decisions.md).
- **Fiche tâche** : la date et l'heure d'échéance occupent deux colonnes, pour que le champ heure reste entièrement visible.
- **Tableaux** (`src/ingestion/`) : un tableau HTML copié depuis Excel devient un tableau Markdown (`html-table.ts`) au lieu d'être aplati ; les `.xlsx` (une section par feuille, lecture XML avec le lecteur ZIP de `.docx`) et les `.csv` (séparateur `;` ou `,` détecté) sont convertis de la même façon (`spreadsheet.ts`, `markdown-table.ts`), sans nouvelle dépendance — [ADR-022](../architecture/decisions.md).
- **Présentations PowerPoint** (`src/ingestion/presentation.ts`) : un `.pptx` déposé (ou joint à un e-mail) devient une section Markdown par diapositive, dans l'ordre du diaporama : titre, texte, tableaux convertis en tableaux Markdown, notes de l'orateur ; les diapositives masquées sont signalées. Même lecteur ZIP que `.docx`, sans nouvelle dépendance — [ADR-032](../architecture/decisions.md).
- **Images** : une image jointe n'est envoyée à l'IA que si le réglage « Analyse des images par l’IA » est activé (désactivé par défaut) et seulement au moment d'une analyse ; sinon la source est refusée avec un message explicite — [ADR-022](../architecture/decisions.md).
- **Reformatage de note ou de fait par l’IA** (`NoteEditorPanel`, `ProjectEventDialog`, `AiService.reformatNote`, `src/main/ai/notes.ts`) : le bouton envoie le brouillon et le contexte du projet ; la proposition s'affiche en diff (`TextDiffView`) et n'est appliquée au brouillon que sur choix. Une réponse vide ou tronquée est refusée — [ADR-023](../architecture/decisions.md).
- **Consommation IA** : chaque appel réussi enregistre ses tokens (entrée, sortie, cache) et son coût estimé local dans `ai_usage` (schéma v7). Un résumé mois / aujourd'hui / total, par fonctionnalité et par modèle, s'affiche en bas à droite de la barre d'état et dans une fenêtre de détail (`AiUsageDialog.tsx`, `src/shared/ai/pricing.ts`) — [ADR-019](../architecture/decisions.md).

### Projets, documentation & historique unifié

- CRUD des projets avec statut, couleur, alias/mots-clés pour l'aide au classement (`src/renderer/src/features/projects/`).
- **Propriétés typées libres** (`entity_property`, `PropertiesPanel.tsx`, `src/shared/properties.ts`) sur les projets et les tâches : clé libre, type déduit de la saisie (texte, nombre, date, oui/non, personne, lien, statut, liste), suggestions des clés déjà employées, métadonnées cachées affichables à la demande. L'agent IA les lit toutes et peut en proposer (`set_property`, bulle et post-actions) — [ADR-031](../architecture/decisions.md).
- **Documentation structurée par projet** façon OneNote : sommaire hiérarchique, page affichée **en lecture** par défaut (rendu Markdown sûr, variante `document` de `MarkdownView`), éditeur Riche ↔ Markdown ouvert par le bouton **Modifier** (directement pour une page tout juste créée), refermé par **Terminer** (qui enregistre) ou **Annuler**, et propositions IA validables (16 000 tokens de sortie, 180 s ; tous les prompts qui rédigent une page lui interdisent de répéter le titre en tête du contenu, `DOC_PAGE_BODY_RULE`) (`ProjectDocsView.tsx`, `src/data/workspace/docs.ts`, `src/main/ai/docs.ts`). L’éditeur se resynchronise quand la page ouverte est modifiée ailleurs (assistant IA, proposition appliquée) ; s’il y a des éditions locales non enregistrées, il les conserve et propose de charger la version à jour plutôt que de l’écraser. Un bouton **Historique** ouvre la liste des versions de la page (date, auteur utilisateur/IA, +/− lignes) avec, pour chacune, le diff par rapport à la version précédente ou le contenu complet (`DocHistoryDialog.tsx`, `projectDocRevisionsList`) — [ADR-017](../architecture/decisions.md).
- **Historique chronologique unifié** par projet : événements datés, notes de réunion et tâches terminées, avec remontée vers la source d'origine.

### Notes & éditeur Riche ↔ Markdown

- Prise de notes fluide avec bascule instantanée entre édition visuelle riche et Markdown brut (`src/renderer/src/components/RichMarkdownEditor.tsx`, `src/renderer/src/features/notes/NotesPage.tsx`).
- Horodatage métier (`occurred_at`), participants et conversion en tâches.
- **Faits consignés en Markdown** : la saisie d'un fait de l'historique (réunion orale, décision, échange Teams…) utilise le même éditeur Riche ↔ Markdown que les notes (`ProjectEventDialog`), et la chronologie du projet le rend en Markdown sûr (`MarkdownView`). Les faits existants, en texte simple, s'affichent à l'identique.
- Liens Markdown (`[libellé](url)`, `<url>`, URL nues) reconnus par `parseInlineRuns` (`src/shared/markdown-blocks.ts`) et rendus cliquables par `ContentLink` dans l'éditeur riche, la documentation et la bulle IA ; ouverture dans le navigateur système pour les seuls liens HTTPS ([ADR-016](../architecture/decisions.md)).
- Tableaux GFM (`| … |` + ligne de délimitation, alignements `:---:`) : bloc `table` conservant le Markdown source (aller-retour sans perte), rendu en tableau HTML sûr (`MarkdownTableView`, cellules en Markdown inline) dans la documentation, les notes et la bulle IA ; en mode Riche, un clic ouvre l'édition du Markdown du tableau. Le parseur est tolérant (nombre de colonnes incohérent entre en-tête, délimitation et lignes — fréquent dans le Markdown généré par l'IA) : les cellules manquantes sont complétées plutôt que de masquer du contenu.
- Listes imbriquées : les éléments `bullet`, `numbered` et `todo` portent un niveau `depth` (absent = racine), déduit de l'indentation à l'analyse (tabulation = 4 colonnes, indentations irrégulières tolérées) ; `layoutListItems` borne les sauts de niveau et numérote chaque niveau séparément, et la sérialisation aligne chaque sous-élément sur la colonne de contenu de son parent (CommonMark). `MarkdownView` décale les sous-listes (puces •, ◦, ▪) ; en mode Riche, Tab / Maj+Tab imbrique ou remonte un élément avec ses sous-éléments (`indentListItem`), Entrée conserve le niveau et Entrée ou Retour arrière sur un élément vide le remonte d'un niveau.

### Planification (Kanban & vue liste globale) & axes transverses

- Tableau **Kanban** triable par priorité, date d'échéance, importance et projet + **vue liste globale** et sous-tâches (`src/renderer/src/features/planning/PlanningPage.tsx`, `TaskDialog.tsx`).
- **Axes transverses** (`src/renderer/src/features/transverse/TransversePage.tsx`) et tâches/notes autonomes sans projet.
- **Brouillons des dialogues** (`src/renderer/src/lib/form-draft.ts`) : la saisie des dialogues de tâche, de projet et de fait d'historique survit à une fermeture sans validation (croix, Échap, clic sur le fond). Seuls les champs modifiés sont retenus, en mémoire uniquement ; le brouillon est effacé à la validation, à la suppression ou par « Annuler ». Un clic sur le fond ne ferme le dialogue que s'il y a commencé : une sélection de texte relâchée hors du cadre ne le ferme plus.

### Ingestion universelle & boîte de réception

- Glisser-déposer global et collage universel (`Ctrl+V`) : e-mails Outlook (`.msg`, `.eml`), texte brut/riche, HTML assaini, `.docx`, `.pptx`, `.xlsx`, `.csv`, `.txt`, `.md`, `.pdf`, images avec conservation locale des pièces jointes (`src/main/ingestion/`, `src/ingestion/`).
- Déduplication des sources déjà ingérées et classement manuel complet à tout moment (`src/renderer/src/features/inbox/`).
- **Validation en deux boutons et post-actions** (`SourceImpactCard.tsx`, `AiService.planSourceImpact`, `src/main/ai/impact.ts`) : « Valider » enregistre puis demande à l'IA les répercussions sur la documentation, les tâches et les notes des projets concernés ; « Valider sans post-action » enregistre seulement. La proposition est stockée (`source_impact`), relue opération par opération (diff des pages) et appliquée par `aiChatApply`. Nouvelle opération `update_task`, également proposée par la bulle IA. Description des opérations et aperçu de diff mis en commun (`lib/ai-operations.ts`, `components/AiOperationView.tsx`) — [ADR-028](../architecture/decisions.md).
- **Réanalyse d'une source déjà classée** : le panneau d'analyse IA reste disponible (« Relancer l'analyse ») et liste les événements déjà issus de la source (`sourceEventsList`) ; la fenêtre « Source brute archivée » ouverte depuis l'historique y mène (`/inbox?id=…`). L'analyse reçoit ces événements (`<deja_enregistre>`) et ne propose que ce qui manque ; rien n'est supprimé — [ADR-027](../architecture/decisions.md).
- **Fiche structurée de chaque source** (`source_extract`, `SourceExtractView.tsx`) : créée dès l'import sans IA (tableaux du corps et des pièces jointes avec leur titre de section, auteur, participants, date — `buildLocalExtract`, `src/shared/ai/extract.ts`), enrichie par l'IA (`AiService.extractSource`, `src/main/ai/extract.ts`) avec le type de document, des éléments typés cités (fonctionnalités, décisions, jalons, risques…), personnes, dates et la description des tableaux, sans que le modèle recopie les lignes. « Analyser avec l'IA » lance classement et structuration en parallèle ; « Structurer avec l'IA » est disponible aussi sur une source déjà classée et dans la fenêtre « Source brute archivée ». La fiche est corrigeable (type, titre, détails, retrait d'un élément) et transmise à l'agent avec `get_source` — [ADR-026](../architecture/decisions.md).

### Moteur IA & bulle conversationnelle

- Configuration fournisseur dans les paramètres (`src/renderer/src/features/settings/AiSettingsCard.tsx`) : authentification par **token / clé API** ou via **`apiKeyHelper`** PowerShell (`src/main/ai/api-key-helper.ts`).
- Appels fournisseur via la pile réseau Chromium (`src/main/net/outbound-fetch.ts`) : proxy système / PAC des VPN et certificats Windows pris en compte ([ADR-014](../architecture/decisions.md)).
- Analyse IA avec **file de validation humaine obligatoire** (`AiReviewCard.tsx`) : découpage multi-sujets (split), détection des actions attendues, proposition de projet ou d'axe transverse, rapprochement des e-mails de réponse.
- **Bulle / chat IA** (`src/main/ai/assistant.ts`, `src/data/workspace/assistant.ts`) permettant de piloter l'application en langage naturel avec aperçu et confirmation des actions avant écriture. Les mises à jour de pages de documentation proposées affichent un **diff ligne à ligne façon `git diff`** (titre, lignes ajoutées/supprimées, contexte replié) calculé côté renderer entre la version actuelle (`projectDocGet`) et la proposition (`src/shared/text-diff.ts`, `src/renderer/src/components/TextDiffView.tsx`) — [ADR-015](../architecture/decisions.md). Une fois validées, les actions appliquées restent affichées dans le fil de la conversation (liste des opérations, bilan, actions non retenues) jusqu’à sa réinitialisation ; cette trace est locale à l’interface et n’est pas renvoyée à l’IA.
- **Historique des discussions de la bulle** (`ai_conversation`, `ConversationHistory` dans `AiChatBubble.tsx`) : chaque discussion est enregistrée à chaque échange (questions, réponses, actions appliquées), listée, rouverte et poursuivie, ou supprimée — [ADR-030](../architecture/decisions.md).
- **Outils en lecture de la bulle** (`parseChatToolCalls`, `AiService.runChatTools`) : `get_project_details`, `search_workspace`, `list_standalone_notes`, `get_event` (contenu complet d'un événement et son `source_id`, `projectEventGet`) et `get_source` (corps puis texte des pièces jointes, par morceaux de 30 000 caractères, `buildSourceToolResult`). Jusqu'à 3 tours de 3 appels, résultats cumulés, dernier tour sans outil. Les aperçus coupés portent `"tronque": true` et les événements exposent leur `source_id`, pour que l'assistant lise le document d'origine plutôt que son résumé. Réponse plafonnée à 16 000 tokens (180 s). La recherche plein texte couvre le texte des pièces jointes (migration v11) — [ADR-024](../architecture/decisions.md).

---

## 4. Qualité, tests et automatisation

- **Vérification complète (`npm run check`)** : vérification TypeScript (`node`, `web`, `tests`), ESLint, Prettier et Vitest (31 fichiers de test, 77 tests unitaires/composants).
- **Hook Git `pre-commit`** : [`.githooks/pre-commit`](../../.githooks/pre-commit) exécute `npm run check` localement avant chaque commit (activable via `npm run hooks:install`).
- **Tests E2E** : Playwright (`tests/e2e/app.spec.ts`) sur le build de production (`npm run test:e2e`).
- **Budgets de bundle** : contrôle automatisé via `npm run size` (`scripts/check-bundle-size.mjs`).
- **CI / Auto-release** : workflow GitHub Actions (`.github/workflows/release.yml`) + `scripts/auto-release.mjs` incrémentant automatiquement la version SemVer (`fix` → patch, `feat` → minor, `BREAKING CHANGE` / `!:` → major), créant le tag, publiant la GitHub Release et attachant les installateurs `.exe` Windows + métadonnées `latest.yml` / `.blockmap` (`npm run dist:win`, avec support des secrets `WIN_CSC_LINK` / `WIN_CSC_KEY_PASSWORD` pour la signature Authenticode).
- **Mise à jour automatique & version** : la barre d'état affiche `dev` en local ou `vX.Y.Z` en build packagé ; en version packagée, `electron-updater` (`src/main/updater/auto-updater.ts`) vérifie, télécharge en arrière-plan et installe automatiquement les nouvelles releases GitHub au redémarrage ou à la fermeture.
