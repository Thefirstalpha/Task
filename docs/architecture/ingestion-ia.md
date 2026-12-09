# Ingestion universelle, moteur IA & assistant

Ce document décrit le fonctionnement complet de l'IA dans **Task** : ingestion par glisser-déposer ou collage universel, découpage multi-sujets, détection d'actions, rapprochement des réponses, bulle d'actions conversationnelle et résumé quotidien.

## 1. Pipeline d'ingestion universelle

```mermaid
flowchart TD
  A["Dépôt (drag & drop) ou Collage (Ctrl+V) : Outlook, Teams, texte, PDF, doc, image"] --> B["Extraction déterministe isolée (métadonnées, texte, OCR/vision si image)"]
  B --> C{"Doublon détecté ?"}
  C -- oui --> C1["Avertissement : ouvrir l'élément existant ou importer quand même"]
  C -- non --> D{"IA configurée & souhaitée ?"}
  D -- non / échec --> M["Classement & saisie manuels directs (projet, transverse, tâche, note)"]
  D -- oui --> E["Analyse IA structurée (index projets + tâches ouvertes en contexte)"]
  E --> F["Découpage (split) en 1..N sujets indépendants"]
  F --> G["Pour chaque sujet : projet existant / nouveau projet / transverse autonome"]
  F --> H["Détection : actions attendues de moi (tâches à créer) + tâches existantes clôturées par une réponse"]
  G --> I["File de validation humaine (Boîte d'ingestion)"]
  H --> I
  I -- "Validation / correction manuelle" --> J["Écriture atomique : SourceItem + ProjectEvent(s) + Task(s) créées/clôturées"]
  J -- "« Valider » (et non « sans post-action »)" --> K["Post-actions IA : documentation, tâches, notes des projets concernés"]
  K -- "Relecture, sélection" --> L["Application atomique (aiChatApply)"]
```

### Entrées supportées (M4)

- **E-mails Outlook Windows** : glisser-déposer depuis Outlook (ou fichier `.msg` / `.eml`), ou copier-coller du fil de mail.
- **Teams & toute application** : collage texte brut ou HTML (nettoyé/converti en texte/Markdown sûr).
- **Documents & PDF** : dépôt ou collage de `.pdf`, `.docx`, `.pptx`, `.txt`, `.md` (extraction texte dans un processus isolé, avec **copie locale conservée** dans `%APPDATA%/Task/attachments/` pour consultation ultérieure — [ADR-011](decisions.md#adr-011--conservation-locale-dune-copie-des-fichiers-pdf-et-images-déposés)).
- **Images / captures d'écran** : collage direct depuis le presse-papiers (`Ctrl+V` d'une capture Teams ou schéma de tableau blanc) ou dépôt `.png` / `.jpg` — copie locale conservée et transmise à un modèle multimodal si supporté ou annotée manuellement (OCR local possible en complément).
- **Repli manuel complet** : à tout moment (si aucun modèle n'est joignable ou si le sujet est trop spécifique), l'utilisateur peut choisir manuellement le projet cible, créer un projet, créer une note ou ajouter des tâches depuis l'aperçu de la source.

### Fiche d'extraction structurée

Chaque source reçoit dès l'import une **fiche structurée** locale (tableaux en lignes et colonnes, auteur, participants, date), sans appel IA. Lors de l'analyse, ou sur le bouton « Structurer avec l'IA », un second appel l'enrichit : type de document, résumé, éléments typés (fonctionnalité, exigence, décision, action, jalon, risque, question, fait) avec propriétés et citation exacte, personnes et systèmes, dates, description des tableaux. Le modèle ne recopie pas les lignes des tableaux, qui restent celles extraites localement. La fiche est conservée après validation, corrigeable par l'utilisateur et lisible par l'agent de la bulle ([ADR-026](decisions.md)).

## 2. Capacités clés de l'analyse IA (M5)

Lors de l'analyse d'une source, le process `main` fournit au modèle un contexte compact (liste des projets actifs avec leurs alias + liste synthétique des tâches ouvertes pertinentes) et attend une sortie JSON validée par `zod` :

1. **Découpage multi-sujets (`splits[]`)** : si un e-mail ou un compte-rendu couvre plusieurs sujets, chaque sujet forme un bloc distinct avec son extrait source (`raw_excerpt`).
2. **Classification** :
   - Rattachement à un **projet existant** (avec justification courte) ;
   - Ou suggestion d'un **nouveau projet** (nom + description) ;
   - Ou classement **transverse / hors projet** (tâche autonome, avec éventuels axes transverses comme _« Sécurité »_).
3. **Historique daté** : formulation claire de ce qui s'est dit ou décidé à la date de la source (`occurred_at`).
4. **Détection des actions attendues de moi** : repérage des demandes explicites ou implicites adressées à l'utilisateur → propositions de `Task` avec priorité et échéance estimée.
5. **Rapprochement d'un e-mail de réponse** : si la source est une réponse (envoyée ou reçue) concernant un sujet suivi, l'IA :
   - propose d'ajouter une entrée de mise à jour dans l'historique du projet ;
   - identifie les **tâches ouvertes potentiellement résolues** par cette réponse et propose de les cocher comme terminées (`close_task_ids[]`).

**Post-actions.** Le bouton principal « Valider » enregistre le classement puis demande à l'IA ses répercussions sur les projets concernés : mise à jour ou création de pages de documentation, modification, création ou clôture de tâches, notes. La proposition est enregistrée et relue opération par opération (diff des pages) avant application. « Valider sans post-action » enregistre seulement le classement ([ADR-028](decisions.md)).

**Réanalyse.** Une source déjà classée peut être réanalysée à tout moment (boîte d'ingestion, ou lien « Relancer l'analyse » depuis un événement de l'historique). Le modèle reçoit les événements déjà issus de la source et ne propose que ce qui manque ou a changé ; la validation ajoute sans rien supprimer ([ADR-027](decisions.md)).

**Règle absolue : validation humaine avant application.** La boîte d'ingestion présente chaque proposition sous forme de cartes modifiables (changer le projet cible, fusionner ou modifier un split, décocher une tâche créée ou clôturée, ajouter un axe transverse) avant le clic sur **Valider**.

## 3. Configuration de l'IA d'entreprise (`token` ou `apiKeyHelper`)

Un écran dédié dans les **Paramètres** permet de configurer le moteur IA :

- **Choix du fournisseur / modèle** : **Anthropic (Claude / passerelle compatible `/v1/messages`)** ou **Google (Gemini / `generateContent`)**.
- **Mode d'authentification au choix** :
  - **Token / Clé API** : saisi dans les paramètres, stocké chiffré via `safeStorage` (DPAPI Windows).
  - **`apiKeyHelper` PowerShell pour Claude** ([ADR-012](decisions.md#adr-012--authentification-apikeyhelper-via-settingsjson-claude-ou-saisie-personnalisée)) : au choix, **importé depuis `%USERPROFILE%\.claude\settings.json`** (avec aperçu avant activation) ou **saisi manuellement** en tant que commande PowerShell personnalisée. Exécuté uniquement côté process `main` (voir [Sécurité](securite.md#sécurité-de-lauthentification-ia-token-et-apikeyhelper)).
- Bouton de test de connexion + indicateur de statut dans la barre d'état.

## 4. Bulle IA d'actions conversationnelles (M5 / M6)

Accessible depuis n'importe quel écran (bouton discret ou raccourci clavier), la **Bulle IA** permet d'agir en langage naturel :

> Exemple : _« J'ai terminé l'audit des accès avec Marc, indique dans le projet Migration IAM que c'est validé et complète la tâche correspondante. »_

Fonctionnement sûr (modèle « plan d'actions validable ») :

1. L'IA reçoit la demande + l'index des projets et tâches ouvertes. Si elle a besoin de plus, elle appelle des outils en lecture seule (jusqu'à 3 tours) : détails d'un projet, recherche, notes autonomes, événement complet (`get_event`) et **source d'origine complète** (`get_source`, texte et pièces jointes lus par morceaux). Un événement issu d'une ingestion n'est qu'un résumé : pour toute analyse fondée sur un document, l'assistant lit la source ([ADR-024](decisions.md)).
2. Elle ne modifie **jamais** la base directement : elle retourne une liste structurée d'opérations proposées (`add_project_event`, `complete_task`, `create_task`, `update_task`, `create_note`, `create_doc_page`, `update_doc_page`, `create_reminder`, `delete_reminder`, `set_property`). Elle lit aussi les propriétés typées, cachées comprises, du projet et de ses tâches ([ADR-031](decisions.md)). Elle connaît la date et l'heure locales : « rappelle-moi à 15 h » ou « toutes les 2 heures » devient un rappel programmé ([ADR-029](decisions.md)).
3. La bulle affiche un **récapitulatif visuel des modifications proposées** (quel projet sera mis à jour, quelle tâche sera clôturée).
4. L'utilisateur clique sur **Appliquer** (ou ajuste/annule).

## 5. Briefing / résumé quotidien IA (M6)

Chaque jour (à la première ouverture ou sur bouton _« Actualiser le briefing »_ dans le Cockpit) :

- Task rassemble localement : tâches échues ou prévues aujourd'hui, tâches haute priorité (projets et transverses), tâches en attente (`waiting`) depuis plusieurs jours, éléments en attente dans la file de validation.
- L'IA rédige un **résumé structuré et actionnable** : _« Priorités du jour »_, _« À ne pas oublier / relances »_, _« Projets chauds »_.
- Le résultat du jour est mis en cache localement (`DailyBriefing`) pour rester instantané à la réouverture de la fenêtre.
