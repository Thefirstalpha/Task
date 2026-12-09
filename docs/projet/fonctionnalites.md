# Catalogue des fonctionnalités

Référentiel des fonctionnalités de **Task**. Chaque ligne possède un identifiant stable réutilisé dans les plans de jalons.

- **Origine** : `Besoin` (exprimé par l'utilisateur) · `Proposition` (suggestion complémentaire) · `Socle` (prérequis technique / sécurité).
- **Statut** : ✅ fait · 🟡 en cours / partiel · ⬜ à faire · 💭 à l'étude.

## A. Interface & expérience utilisateur

| ID  | Fonctionnalité                                                                                    | Origine     | Jalon cible | Statut |
| --- | ------------------------------------------------------------------------------------------------- | ----------- | ----------- | ------ |
| A01 | Coque Electron façon éditeur de code : barre de titre intégrée, barre latérale, barre d'état      | Besoin      | M0          | ✅     |
| A02 | Thème « Vice Sunset » repris de Fluxo : clair / sombre / système appliqué sans flash au démarrage | Besoin      | M0          | ✅     |
| A03 | Polices embarquées (`Inter Variable`, `Bebas Neue`), composants de base, accessibilité WCAG AA    | Socle       | M0          | ✅     |
| A04 | Zone de dépôt universelle (drag & drop global + collage `Ctrl+V` sur toute l'application)         | Besoin      | M4          | ✅     |
| A05 | Capture rapide (raccourci clavier pour note à chaud ou collage immédiat)                          | Proposition | M2          | 💭     |
| A06 | Palette de commandes (`Ctrl+K`) et raccourcis clavier                                             | Proposition | M6          | ✅     |

## B. Socle local, sécurité & chiffrement Windows

| ID  | Fonctionnalité                                                                                      | Origine | Jalon cible | Statut |
| --- | --------------------------------------------------------------------------------------------------- | ------- | ----------- | ------ |
| B01 | Isolation Electron stricte (`sandbox`, `contextIsolation`, protocole privé `app://`, CSP)           | Socle   | M0          | ✅     |
| B02 | Base SQLite chiffrée (SQLCipher) déverrouillée automatiquement via session Windows (`safeStorage`)  | Besoin  | M1          | ✅     |
| B03 | Sauvegardes locales et export complet (JSON / Markdown)                                             | Socle   | M1          | ✅     |
| B04 | Assainissement strict des contenus HTML (Outlook, Teams) et isolation des parseurs PDF/documents    | Socle   | M4          | ✅     |
| B05 | Politique stricte chaîne d'approvisionnement (`.npmrc`, `allowScripts`, délai 7 j) et logs expurgés | Besoin  | M0          | ✅     |

## C. Projets, transverses & historique

| ID  | Fonctionnalité                                                                                                                                                                                                                                       | Origine | Jalon cible | Statut |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------- | ------ |
| C01 | Gestion des projets : création, alias/mots-clés (aide au classement IA), statut, couleur                                                                                                                                                             | Besoin  | M1          | ✅     |
| C02 | Axes / étiquettes transverses multi-projets (ex. « Sécurité ») + tâches/notes autonomes sans projet                                                                                                                                                  | Besoin  | M1          | ✅     |
| C03 | Historique chronologique unifié par projet : événements validés + notes de réunion + tâches finies                                                                                                                                                   | Besoin  | M2          | ✅     |
| C04 | Filtrage de l'historique par type (mail, Teams, réunion, note, tâche achevée), date ou axe transverse                                                                                                                                                | Besoin  | M2          | ✅     |
| C05 | Vues transverses : consulter toutes les tâches/notes hors projet ou filtrées par un axe transverse                                                                                                                                                   | Besoin  | M2 / M3     | ✅     |
| C06 | Remontée directe vers la source d'origine (texte, métadonnées, pièce jointe) depuis l'historique                                                                                                                                                     | Besoin  | M2 / M4     | ✅     |
| C07 | Propriétés typées libres (texte, nombre, date, personne, statut…) sans configuration préalable, visibles ou cachées, accessibles à l’agent IA (projets et tâches) — [ADR-025](../architecture/decisions.md), [ADR-031](../architecture/decisions.md) | Besoin  | M6+         | ✅     |

## D. Notes & comptes-rendus de réunion

| ID  | Fonctionnalité                                                                                                                                              | Origine | Jalon cible | Statut |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------- | ------ |
| D01 | Éditeur de notes visuel fluide (type OneNote/Notion) avec bascule facile vers/depuis le Markdown                                                            | Besoin  | M2          | ✅     |
| D02 | Horodatage métier (date de la réunion) et participants / interlocuteurs                                                                                     | Besoin  | M2          | ✅     |
| D03 | Conversion de lignes/cases de note en tâches et extraction IA des actions attendues de moi                                                                  | Besoin  | M2 / M5     | ✅     |
| D04 | Markdown dans les faits consignés de l’historique (réunion orale, décision, échange Teams…) : saisie Riche ↔ Markdown et rendu Markdown dans la chronologie | Besoin  | M6+         | ✅     |

## E. Planification & tâches (façon Teams / Planner)

| ID  | Fonctionnalité                                                                                                 | Origine     | Jalon cible | Statut |
| --- | -------------------------------------------------------------------------------------------------------------- | ----------- | ----------- | ------ |
| E01 | Vue **Kanban** par colonnes/statuts, avec tri par priorité, date d'échéance, importance, projet                | Besoin      | M3          | ✅     |
| E02 | **Vue liste globale** regroupant toutes les tâches (projets + tâches transverses autonomes)                    | Besoin      | M3          | ✅     |
| E03 | Propriétés d'une tâche : titre, description, projet (optionnel), axes transverses, priorité, échéance, origine | Besoin      | M3          | ✅     |
| E04 | Sous-tâches / checklist dans une tâche                                                                         | Proposition | M3          | ✅     |

## F. Ingestion universelle & moteur IA

| ID  | Fonctionnalité                                                                                                                                                                                                                                                                                                                                             | Origine     | Jalon cible | Statut |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ----------- | ------ |
| F01 | Glisser-déposer Outlook Windows (`.msg`, `.eml`, drop direct) et collage universel (`Ctrl+V`)                                                                                                                                                                                                                                                              | Besoin      | M4          | ✅     |
| F02 | Support multi-formats au collage/dépôt : texte brut/riche, documents (`.docx`, `.pptx`, `.txt`, `.md`), PDF, images (avec copie locale conservée)                                                                                                                                                                                                          | Besoin      | M4          | ✅     |
| F03 | Saisie / classement **manuel complet** si détection impossible ou si l'utilisateur préfère trier lui-même                                                                                                                                                                                                                                                  | Besoin      | M4          | ✅     |
| F04 | Menu de configuration IA : sélection fournisseur + auth par **token/clé API** OU **`apiKeyHelper` PowerShell** (`settings.json` ou commande saisie)                                                                                                                                                                                                        | Besoin      | M5          | ✅     |
| F05 | Découpage IA multi-sujets (split), match projet existant / proposition nouveau projet / transverse                                                                                                                                                                                                                                                         | Besoin      | M5          | ✅     |
| F06 | Détection IA des **actions attendues de moi** → proposition d'ajout dans les tâches à faire                                                                                                                                                                                                                                                                | Besoin      | M5          | ✅     |
| F07 | Rapprochement des **e-mails de réponse** : mise à jour de l'historique projet + clôture de tâches liées                                                                                                                                                                                                                                                    | Besoin      | M5          | ✅     |
| F08 | **File de validation humaine obligatoire** avant toute création/modification proposée par l'IA                                                                                                                                                                                                                                                             | Besoin      | M5          | ✅     |
| F09 | Déduplication des sources déjà ingérées                                                                                                                                                                                                                                                                                                                    | Proposition | M4          | ✅     |
| F10 | Fiche d’extraction structurée systématique pour toute source (type de document, tableaux, éléments typés, personnes, dates), conservée et reliée aux extraits d’origine — [ADR-025](../architecture/decisions.md), [ADR-026](../architecture/decisions.md)                                                                                                 | Besoin      | M6+         | ✅     |
| F11 | Validation en deux boutons : « Valider » déclenche les post-actions (documentation, tâches, projet, proposées puis relues), « Valider sans post-action » applique seulement le classement ; modification de tâches existantes (`update_task`), aussi depuis la bulle IA — [ADR-025](../architecture/decisions.md), [ADR-028](../architecture/decisions.md) | Besoin      | M6+         | ✅     |
| F12 | Relance manuelle de l’analyse d’une source déjà classée (depuis la boîte d’ingestion ou un événement de l’historique), avec rappel de ce qui en est déjà issu et propositions limitées à ce qui manque — [ADR-027](../architecture/decisions.md)                                                                                                           | Besoin      | M6+         | ✅     |

## G. Assistant quotidien, bulle IA & recherche

| ID  | Fonctionnalité                                                                                                                                                                                                                                                      | Origine | Jalon cible | Statut |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------- | ------ |
| G01 | **Bulle / chat IA** pour automatiser des actions (ex. clôturer une tâche + noter l'avancement du projet) après confirmation                                                                                                                                         | Besoin  | M5 / M6     | ✅     |
| G02 | **Briefing / résumé quotidien IA** : tâches du jour, échéances, points d'attention et relances                                                                                                                                                                      | Besoin  | M6          | ✅     |
| G03 | Recherche plein texte (SQLite FTS5) sur projets, historiques, notes, tâches et sources                                                                                                                                                                              | Besoin  | M6          | ✅     |
| G04 | Documentation structurée par projet façon OneNote (sommaire hiérarchique, éditeur Riche/Markdown, propositions IA validées)                                                                                                                                         | Besoin  | M6+         | ✅     |
| G05 | Aperçu des modifications de documentation proposées par la bulle IA (diff ligne à ligne avant validation)                                                                                                                                                           | Besoin  | M6+         | ✅     |
| G06 | Liens Markdown cliquables (notes, documentation, bulle IA) ouverts dans le navigateur système                                                                                                                                                                       | Besoin  | M6+         | ✅     |
| G07 | Trace persistante dans le fil de la bulle IA des actions validées (opérations appliquées, bilan, actions non retenues)                                                                                                                                              | Besoin  | M6+         | ✅     |
| G08 | Historique consultable des versions des pages de documentation (auteur utilisateur/IA, diff avec la version précédente)                                                                                                                                             | Besoin  | M6+         | ✅     |
| G09 | Rendu des tableaux Markdown (GFM) dans la documentation, les notes et la bulle IA, édition en Markdown depuis le mode Riche                                                                                                                                         | Besoin  | M6+         | ✅     |
| G10 | Briefing du jour généré automatiquement à l'ouverture (une fois par jour), briefings précédents consultables                                                                                                                                                        | Besoin  | M6+         | ✅     |
| G11 | Suivi local de la consommation IA : tokens et coût estimé (aujourd'hui, mois, total ; par fonctionnalité et modèle)                                                                                                                                                 | Besoin  | M6+         | ✅     |
| G12 | Heure limite optionnelle sur les tâches (« avant midi »), retard à l'heure près, propositions IA et saisie d'ingestion                                                                                                                                              | Besoin  | M6+         | ✅     |
| G13 | Rappels horaires sur les tâches à finir vite : choix IA parmi des candidats filtrés par règles locales, silence pendant un partage Teams                                                                                                                            | Besoin  | M6+         | 🟡     |
| G14 | Tableaux Excel : copier-coller converti en tableau Markdown (colonnes conservées), import des `.xlsx` (une section par feuille) et des `.csv`                                                                                                                       | Besoin  | M6+         | ✅     |
| G15 | Analyse des images par l’IA (captures de tableaux) : transmission explicite, désactivée par défaut                                                                                                                                                                  | Besoin  | M6+         | 🟡     |
| G16 | Reformatage d’une note ou d’un fait consigné par l’IA avec le contexte du projet (titre, alias, documentation, tâches ouvertes) : proposition relue en diff, jamais enregistrée directement                                                                         | Besoin  | M6+         | ✅     |
| G17 | Accès de la bulle IA aux sources complètes : lecture par morceaux d’une source et de ses pièces jointes, d’un événement, plusieurs tours d’outils, recherche dans le texte des pièces jointes — [ADR-024](../architecture/decisions.md)                             | Besoin  | M6+         | ✅     |
| G18 | Historique des conversations IA (reprendre ou consulter une discussion passée de la bulle) — [ADR-030](../architecture/decisions.md)                                                                                                                                | Besoin  | M6+         | ✅     |
| G19 | Rappels programmés à une heure précise ou répétés (intervalle, quotidien, jours ouvrés, hebdomadaire), créés depuis le Cockpit ou demandés à la bulle IA, notifiés automatiquement et différés pendant un partage d’écran — [ADR-029](../architecture/decisions.md) | Besoin  | M6+         | ✅     |
| G20 | Import des présentations PowerPoint `.pptx` (dépôt ou pièce jointe) : une section par diapositive avec titre, texte, tableaux et notes de l’orateur — [ADR-032](../architecture/decisions.md)                                                                       | Besoin  | M6+         | ✅     |
