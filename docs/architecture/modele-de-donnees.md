# Modèle de données (cible)

Ce document décrit le modèle conceptuel cible stocké localement dans SQLite / SQLCipher. Il intègre le découpage multi-sujets, les tâches transverses sans projet, la conservation locale des pièces jointes, l'historique unifié et les actions de l'assistant IA.

## Règles transverses

1. **Distinction Source vs Fragment (Split).** Une `SourceItem` (e-mail, collage Teams, PDF, image, note brute) est enregistrée une fois. Si elle traite de plusieurs sujets, elle produit `N` fragments (`IngestionItem`) : chacun peut viser un projet différent, une tâche transverse autonome, ou créer un nouveau projet.
2. **Transverses = double dimension.**
   - **Tâches / notes autonomes sans projet** (`project_id IS NULL`) : actions ponctuelles ou hors projet (ex. _« répondre au mail de Yannick »_).
   - **Axes / étiquettes transverses (`TransverseTopic`)** : thèmes croisés (ex. _« Sécurité »_, _« Infra »_) pouvant être posés sur un projet, une tâche (avec ou sans projet), un événement ou une note.
3. **Double datation.** Chaque source et événement distingue `occurred_at` (date réelle de l'e-mail ou de la réunion) et `created_at` (date d'enregistrement).
4. **Traçabilité & cycle de vie des tâches.** Chaque tâche conserve un lien vers sa source/événement déclencheur (`source_event_id`) ET peut être clôturée par un événement ultérieur (`closed_by_event_id`, par exemple un e-mail de réponse ingéré).
5. **Historique unifié par projet.** La chronologie d'un projet combine en lecture les `ProjectEvent` (mails, Teams, réunions), les `Note` datées et les `Task` terminées (`completed_at`), avec filtrage par type.

## Diagramme entités-relations

```mermaid
erDiagram
  PROJECT ||--o{ PROJECT_EVENT : "événements datés"
  PROJECT ||--o{ NOTE : regroupe
  PROJECT ||--o{ TASK : porte
  PROJECT }o--o{ TRANSVERSE_TOPIC : "lié à"

  SOURCE_ITEM ||--o{ SOURCE_ATTACHMENT : "contient (images, PDF, fichiers)"
  SOURCE_ITEM ||--o{ INGESTION_ITEM : "découpée en (split)"

  INGESTION_ITEM }o--o| PROJECT : "cible ou propose"
  INGESTION_ITEM ||--o| PROJECT_EVENT : "crée / met à jour"
  INGESTION_ITEM ||--o{ TASK : "propose création ou clôture"
  INGESTION_ITEM }o--o{ TRANSVERSE_TOPIC : "rattache"

  PROJECT_EVENT }o--o{ TRANSVERSE_TOPIC : "étiqueté"
  NOTE }o--o{ TRANSVERSE_TOPIC : "étiquetée"
  TASK }o--o{ TRANSVERSE_TOPIC : "étiquetée"

  TASK ||--o{ TASK_CHECKLIST_ITEM : "sous-étapes"
  PROJECT_EVENT |o--o{ TASK : "déclenche / clôture"
  NOTE |o--o{ TASK : "extrait"
```

## Entités principales

| Entité                | Rôle                                                                                                                         | Champs clés pressentis                                                                                                                                                                                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Project**           | Dossier suivi dans la durée.                                                                                                 | `id`, `name`, `code`, `aliases` (mots-clés pour l'IA), `description`, `status` (`active`, `paused`, `done`, `archived`), `color`, `updated_at`                                                                                                                                                       |
| **TransverseTopic**   | Axe transverse réutilisable à travers projets et tâches autonomes.                                                           | `id`, `name`, `description`, `color`, `archived`                                                                                                                                                                                                                                                     |
| **SourceItem**        | Entrée brute ingérée (Outlook, Teams, réunion, fichier, collage universel).                                                  | `id`, `kind` (`email`, `teams`, `meeting`, `document`, `image`, `clipboard`), `title`, `sender_or_author`, `occurred_at`, `raw_text`, `content_hash`, `external_ref`                                                                                                                                 |
| **SourceAttachment**  | Fichier, PDF ou image déposé/collé avec une source, conservé localement par empreinte SHA-256 (`ADR-011`).                   | `id`, `source_id`, `filename`, `mime_type`, `size_bytes`, `sha256`, `extracted_text`, `storage_ref`                                                                                                                                                                                                  |
| **IngestionItem**     | Proposition issue du découpage IA (ou saisie manuelle) en attente de validation.                                             | `id`, `source_id`, `split_index`, `action_kind` (`create_event`, `update_project`, `close_tasks`, `transverse_only`), `target_project_id`, `proposed_new_project`, `summary`, `raw_excerpt`, `status` (`pending`, `accepted`, `rejected`), `confidence`                                              |
| **ProjectEvent**      | Événement daté dans l'historique d'un projet (info, décision, mail reçu/envoyé, réunion).                                    | `id`, `project_id`, `source_id`, `event_type` (`email`, `teams`, `meeting`, `decision`, `milestone`, `update`), `occurred_at`, `title`, `content`, `actors`                                                                                                                                          |
| **Note**              | Note structurée (éditeur riche ↔ Markdown). Peut être liée à un projet ou autonome/transverse.                               | `id`, `project_id` (nullable), `title`, `body_markdown`, `meeting_date`, `participants`, `pinned`, `updated_at`                                                                                                                                                                                      |
| **Task**              | Tâche actionnable (vue Kanban + liste globale). `project_id` est nul pour les tâches transverses.                            | `id`, `project_id` (nullable), `source_event_id` (nullable), `closed_by_event_id` (nullable), `title`, `description`, `column_status` (`todo`, `in_progress`, `waiting`, `done`), `priority` (`low`, `medium`, `high`, `urgent`), `importance`, `due_date`, `waiting_on`, `position`, `completed_at` |
| **TaskChecklistItem** | Sous-étape cochable dans une tâche.                                                                                          | `id`, `task_id`, `label`, `done`, `position`                                                                                                                                                                                                                                                         |
| **DailyBriefing**     | Résumé quotidien IA, un par jour : généré à l'ouverture si absent, conservé pour consultation.                               | `id`, `briefing_date` (`AAAA-MM-JJ`), `summary_markdown`, `highlighted_task_ids`, `generated_at`, `provider_id`                                                                                                                                                                                      |
| **WorkContext**       | Contexte de travail de l'utilisateur (rôle, périmètre, outils, informations transverses), joint aux appels IA. Ligne unique. | `id` (toujours `1`), `content_markdown` (8 000 caractères au plus), `updated_at`                                                                                                                                                                                                                     |

## Règles clés

- **Identifiants** : UUIDv7 (triables chronologiquement).
- **Horodatages et dates** : dates métier calendaires `AAAA-MM-JJ` (`occurred_at`, `meeting_date`, `due_date`) ; horodatages UTC ISO 8601 (`created_at`, `updated_at`, `completed_at`).
- **Tables `STRICT` (schémas v1 à v4)** : toutes les tables cœur (`project`, `transverse_topic`, `project_transverse`, `project_event` — enrichi en v2 avec `source_id`, `project_event_transverse`, `note`, `note_transverse`, `task`, `task_transverse`, `task_checklist_item`, `source_item`, `source_attachment`, `source_analysis`, `daily_briefing`) utilisent `STRICT` et des clés étrangères actives (`PRAGMA foreign_keys = ON`).
- **Recherche plein texte** : index virtuel SQLite `FTS5` (`search_index`, `unicode61 remove_diacritics 2`) maintenu par déclencheurs SQL sur les projets, événements d'historique, notes, tâches et sources. Depuis le schéma v11, l'entrée `source` agrège l'auteur, le texte brut et le texte extrait de toutes ses pièces jointes ; des déclencheurs sur `source_attachment` (ajout, modification de `extracted_text`, suppression) la reconstruisent.
- **Tâche déclenchée ou clôturée par l'ingestion** : lorsqu'un e-mail de réponse est ingéré, l'IA peut proposer un `IngestionItem` contenant à la fois l'événement de mise à jour (`ProjectEvent`) et la liste des `Task` existantes dont le statut passerait à `done` après validation de l'utilisateur.
- **Pièces jointes locales (`SourceAttachment`)** : les copies locales (e-mails, PDF, documents, images) sont stockées et dédupliquées par SHA-256 dans le dossier géré par Task (`%APPDATA%/Task/attachments/`), afin de pouvoir être rouvertes depuis n'importe quel événement ou note liée.
- **Documentation structurée par projet (`ProjectDocPage`, `ProjectDocProposal`, schéma v5)** :
  - `project_doc_page` : pages hiérarchiques rattachées à un projet (`parent_id` auto-référentiel avec `ON DELETE SET NULL`, `title`, `body_markdown`, `position`, `ai_suggested`), indexées en plein texte dans `search_index` (`kind = 'doc'`) via triggers SQLite FTS5.
  - `project_doc_proposal` : file d'attente de proposition IA par projet (`proposal_json`, `model`, `created_at`), jamais appliquée sans validation explicite de l'utilisateur (`projectDocProposalApply`).
- **Propriétés typées libres (`entity_property`, schéma v16)** — [ADR-031](decisions.md) : `entity_kind` ∈ `project` | `task` | `note` | `event` | `source` + `entity_id` (référence polymorphe, nettoyée par déclencheurs à la suppression de l'entité), `key` (unique par entité), `value_type` ∈ `text` | `number` | `date` | `boolean` | `person` | `url` | `status` | `list`, `value_json`, `visibility` ∈ `visible` | `hidden`, `origin` ∈ `user` | `ai` | `system`, `source_id` (`ON DELETE SET NULL`). Écrire une clé existante remplace sa valeur et son type. 60 propriétés par entité au plus.
- **Contexte de travail (`work_context`, schéma v17)** — [ADR-034](decisions.md) : une seule ligne (`id = 1`, contrainte `CHECK`), remplacée à chaque enregistrement, sans historique de versions. Absente tant que l'utilisateur n'a rien enregistré (lu comme un document vide). Taille limitée à 8 000 caractères à la validation des entrées, car le document est transmis intégralement à chaque appel IA.
- **Discussions de la bulle IA (`ai_conversation`, schéma v15)** — [ADR-030](decisions.md) : `id` (UUIDv7 attribué par la bulle), `title`, `project_id` (`ON DELETE SET NULL`), `messages_json` (questions, réponses, traces d'actions appliquées ; 400 au plus), `message_count`, `created_at`, `updated_at`. Remplacée en entier à chaque enregistrement.
- **Rappels programmés (`scheduled_reminder`, schéma v14)** — [ADR-029](decisions.md) : `id`, `title`, `message`, `task_id` (`ON DELETE CASCADE`), `project_id` (`ON DELETE SET NULL`), `next_at` (date-heure locale `AAAA-MM-JJTHH:MM`), `repeat_kind` ∈ `none` | `interval` | `daily` | `weekdays` | `weekly`, `interval_minutes` (5 à 10 080, obligatoire pour `interval`), `until_at` (fin facultative d'une répétition), `active`, `last_fired_at`, `origin` ∈ `user` | `ai`. Une fois affiché (`scheduledRemindersFire`), un rappel répété passe à l'occurrence suivante après l'heure courante, un rappel unique est désactivé et conservé.
- **Post-actions d'une source (`source_impact`, schéma v13)** — [ADR-028](decisions.md) : une proposition par source (`source_id` clé primaire, `ON DELETE CASCADE`), `plan_json` validé par `aiImpactPlanSchema` (résumé + 30 opérations au plus, format de la bulle IA), `model`, `created_at`. Conservée jusqu'à « Appliquer » (via `aiChatApply`) ou « Écarter ».
- **Modification de tâche par l'IA (`update_task`)** : seuls les champs fournis changent (titre, description, priorité, statut `todo` | `in_progress` | `waiting`, échéance). Une `dueDate` à `null` efface la date et l'heure ; une nouvelle date sans heure efface l'heure. Une tâche `done` n'est jamais modifiée (`WHERE column_status != 'done'`).
- **Réanalyse d'une source** : une `SourceItem` au statut `processed` peut être réanalysée et revalidée. Les `ProjectEvent` déjà liés (`source_id`, lus par `sourceEventsList`) sont conservés ; la nouvelle validation ajoute des événements, notes et tâches sans en supprimer ni en remplacer ([ADR-027](decisions.md)).
- **Fiche d'extraction structurée (`source_extract`, schéma v12)** — [ADR-026](decisions.md) :
  - une ligne par source (`source_id` clé primaire, `ON DELETE CASCADE`), `extract_json` validé par `sourceExtractSchema`, `model` (vide = extraction locale seule), `created_at`, `updated_at`. Contrairement à `source_analysis`, elle est conservée après validation.
  - Contenu : `docType` (`email`, `meeting_minutes`, `backlog`, `specification`, `report`, `planning`, `discussion`, `other`), `summary`, `tables[]` (`origin`, `title`, `columns`, `rows`, `rowKind`, `description`), `items[]` (`kind` ∈ `feature` | `requirement` | `decision` | `action` | `milestone` | `risk` | `question` | `fact`, `title`, `details`, `attributes` libres texte/nombre/booléen, `excerpt` = citation d'origine), `entities[]` (`person`, `organization`, `system`, `other`), `dates[]`, `editedByUser`.
  - Bornes : 30 tableaux, 40 colonnes, 2 000 lignes par tableau, 300 éléments, 30 propriétés par élément.
  - Créée localement dans la transaction d'import ; une source sans ligne (antérieure à la v12) reçoit une fiche locale calculée à la lecture (`sourceExtractGet`). Écriture par `sourceExtractSave` (structuration IA ou correction utilisateur).
- **Heure d'échéance des tâches (`task.due_time`, schéma v8)** : colonne `TEXT` nullable `HH:MM` (heure locale), toujours accompagnée d'une `due_date`. `due_date` garde son CHECK inchangé. Le CHECK de `due_time` s'appuie sur `time(due_time || ':00') IS …` : une heure invalide (`25:00`, `9:30`) est refusée par la base. Effacer la date efface l'heure ; une heure sans date est refusée à la mise à jour et ignorée à la création.
- **État des rappels (`task_reminder`, schéma v9)** : une ligne par tâche ayant déjà été rappelée (`last_notified_at`, `last_kind` ∈ `deadline-soon` | `critical` | `routine`, `last_due_key` = échéance notée). Sert à l'anti-répétition et disparaît avec la tâche (`ON DELETE CASCADE`). Seuls les rappels réellement affichés sont enregistrés.
- **Journal de consommation IA (`ai_usage`, schéma v7, libellé `reminders` ajouté en v9)** : la table est reconstruite en v9 car son CHECK ne peut pas être modifié en place ; les lignes existantes sont recopiées.
  : une ligne par appel fournisseur réussi (`occurred_at`, `feature` ∈ `test` | `analysis` | `chat` | `briefing` | `docs`, `provider`, `model`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_write_tokens`, `cost_usd`). Aucun contenu de prompt ni de réponse n'est stocké. `cost_usd` est figé à l'enregistrement, au tarif connu à ce moment ; `NULL` si le modèle n'a pas de tarif (il est alors compté à part dans la synthèse).
- **Historique des pages de documentation (`ProjectDocRevision`, schéma v6)** :
  - `project_doc_revision` : une ligne par état successif d'une page (`page_id` avec `ON DELETE CASCADE`, `title`, `body_markdown`, `origin` ∈ `user` | `ai`, `recorded_at` = `updated_at` de la page), identifiant entier auto-incrémenté qui fixe l'ordre chronologique.
  - Alimentée **uniquement par triggers SQL** (`AFTER INSERT`, `AFTER UPDATE OF title, body_markdown` lorsque l'un des deux change réellement) : tous les écrivains sont couverts (éditeur, `projectDocProposalApply`, `aiChatApply`). Les déplacements (`parent_id`, `position`) ne créent pas de version. `origin` est déduit de `ai_suggested` de la page après écriture.
  - La révision la plus récente correspond toujours à la version actuelle ; la migration v6 initialise une révision par page existante. Lecture seule via `projectDocRevisionsList { pageId }` (plus récente d'abord) ; pas de restauration ni de purge à ce stade.
