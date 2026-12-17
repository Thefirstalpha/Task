# Journal des décisions d'architecture

Chaque décision structurante est consignée ici avec son contexte, le choix retenu et ses conséquences. Une décision actée ne s'efface pas : si elle change, une nouvelle ADR la remplace.

---

### ADR-001 — Socle Electron + React + TypeScript

- **Statut** : acceptée (cadrage initial).
- **Contexte** : besoin explicite d'une application de bureau en ElectronJS avec React, devant intégrer du glisser-déposer système (e-mails Outlook, fichiers), un stockage local fiable et une interface riche (notes, tableau Planner, timeline de projet).
- **Décision** : architecture Electron avec React et TypeScript strict (alignée sur l'outillage de Fluxo : `electron-vite`, Tailwind CSS 4, `zod`).
- **Conséquences** : isolation stricte obligatoire entre renderer et process main, car l'application manipulera du contenu externe (e-mails, HTML Teams).

### ADR-002 — Identité visuelle « Vice Sunset » reprise de Fluxo

- **Statut** : acceptée (cadrage initial).
- **Contexte** : demande explicite de reprendre le même thème de couleur que Fluxo.
- **Décision** : réutiliser la palette « Vice Sunset » (neutres `#f8f8f8` / `#ffffff` en clair et `#181818` / `#1f1f1f` en sombre, accents rose/orange/violet/lagon, dégradés sunset/action, typographie `Inter Variable` + `Bebas Neue`, contrastes WCAG AA) documentée dans [système de design](../design/systeme-de-design.md). Le préfixe des tokens CSS est `--tk-*`.
- **Conséquences** : même coque façon éditeur de code, polices embarquées localement, pilotage du thème via `nativeTheme.themeSource` pour éviter tout flash au démarrage.

### ADR-003 — Sécurité par isolation des processus (modèle Fluxo)

- **Statut** : acceptée (cadrage initial).
- **Contexte** : ingestion d'e-mails Outlook et de copier-coller externes pouvant contenir du HTML/script malveillant ou des données confidentielles d'entreprise.
- **Décision** : adopter dès M0 le modèle d'isolation de Fluxo : renderer sandboxé sans Node.js, protocole privé `app://task/`, CSP stricte, preload minimal typé (`window.task`), validation `zod` côté main, assainissement des contenus avant rendu.
- **Conséquences** : aucun accès réseau ou disque direct depuis React ; toute lecture de fichier ou appel IA passe par le process main.

### ADR-004 — Ingestion en deux temps : découpage multi-sujets + file de validation humaine

- **Statut** : acceptée (cadrage initial).
- **Contexte** : un même e-mail ou une note de réunion peut traiter de plusieurs projets et sujets transverses ; une erreur de classement automatique polluerait l'historique d'un mauvais projet.
- **Décision** : l'IA produit une proposition structurée (découpage en N fragments, projet existant ou nouveau projet, entrées d'historique datées, tâches) placée dans une **file de validation** avant intégration définitive.
- **Conséquences** : la source mère (`SourceItem`) est modélisée séparément des fragments validés (`IngestionItem` → `ProjectEvent` / `Task`), garantissant la traçabilité et le droit à l'erreur.

---

### ADR-005 — Identité Task, usage privé sous Windows et chaîne d'approvisionnement stricte

- **Statut** : acceptée (2026-11-25).
- **Contexte** : réponses aux questions Q1 et Q2.
- **Décision** : le nom officiel est **Task** (`appId` local dédié) ; le projet est un outil **personnel privé** ciblant **Windows** en priorité (pas de boilerplate de dépôt open source public ni de packaging multi-OS requis en v1). La politique stricte de chaîne d'approvisionnement npm de Fluxo est adoptée dans [`.npmrc`](../../.npmrc) (`npm >= 12`, `strict-allow-scripts=true`, `min-release-age=7`, `save-exact=true`).
- **Conséquences** : packaging concentré sur Windows (`nsis` / portable), installation de paquets maîtrisée et reproductible.

### ADR-006 — Base locale SQLCipher déverrouillée par la session Windows (`safeStorage`)

- **Statut** : acceptée (2026-11-25).
- **Contexte** : réponse à Q2 sur la protection des e-mails et notes professionnelles au repos sur Windows.
- **Décision** : utiliser **SQLite3 Multiple Ciphers (SQLCipher)** dans un `utilityProcess` dédié. La clé aléatoire de 256 bits est enveloppée via `electron.safeStorage` (DPAPI Windows), de sorte que la base se déverrouille automatiquement dans la session Windows de l'utilisateur sans demander de mot de passe à chaque ouverture.
- **Conséquences** : protection au repos contre une copie brute du fichier `.sqlite` hors session Windows, tout en préservant un démarrage instantané.

### ADR-007 — Ingestion universelle (Outlook, collage multi-formats, PDF, images) avec repli manuel

- **Statut** : acceptée (2026-11-25).
- **Contexte** : réponse à Q3. L'utilisateur souhaite glisser depuis Outlook Windows ou copier-coller depuis Teams/n'importe quelle app du texte, des documents, des PDF et des images, tout en pouvant classer manuellement si l'IA échoue ou hésite.
- **Décision** : offrir une zone de dépôt et un raccourci `Ctrl+V` universels capables d'accepter `.msg`, `.eml`, texte/HTML, PDF, documents bureautiques et images (presse-papiers ou fichiers), traités dans un module isolé `src/ingestion/`. Toute source peut être classée et découpée **manuellement** sans dépendre de l'IA.
- **Conséquences** : le modèle `SourceItem` intègre `SourceAttachment` dès le design ; l'interface d'ingestion prévoit toujours l'édition manuelle du projet, du titre et des tâches.

### ADR-008 — IA d'entreprise configurable (`token` ou `apiKeyHelper`) avec validation systématique

- **Statut** : acceptée (2026-11-25).
- **Contexte** : réponse à Q4. En contexte professionnel, l'accès IA passe par l'infrastructure fournie par l'entreprise (token API ou `apiKeyHelper` pour Claude) et toute décision automatique doit être confirmée par l'utilisateur.
- **Décision** : intégrer un menu Paramètres permettant de sélectionner le fournisseur IA et le mode d'authentification (**clé/token chiffré par `safeStorage`** OU **commande `apiKeyHelper` exécutée exclusivement côté `main`** avec timeout et sans journalisation du jeton). Aucune action IA (création, classement, split, clôture) n'est validée sans confirmation explicite de l'utilisateur.
- **Conséquences** : pas de clé IA en clair sur disque ni dans le renderer ; abstraction `AiProvider` côté `main`.

### ADR-009 — Modèle unifié Projets / Transverses autonomes, Kanban + Liste, Éditeur Riche ↔ Markdown

- **Statut** : acceptée (2026-11-25).
- **Contexte** : réponse à Q5 sur l'organisation du travail, l'éditeur de notes et l'historique.
- **Décision** :
  1. **Transverses** : `Task.project_id` et `Note.project_id` sont **optionnels** (tâches/notes autonomes hors projet, ex. _« répondre à Yannick »_), tandis que `TransverseTopic` permet de lier un thème transverse (ex. _« Sécurité »_) à travers plusieurs projets.
  2. **Rapprochement des réponses** : l'IA détecte les actions attendues de l'utilisateur dans les notes/mails et propose lors de l'ingestion d'un mail de réponse de mettre à jour le projet et de marquer les tâches liées comme terminées.
  3. **Planification** : vue **Kanban** (triable par priorité, date, importance) + **vue liste globale**.
  4. **Éditeur** : éditeur visuel riche au quotidien avec **bascule fluide vers/depuis le Markdown**.
  5. **Historique de projet** : frise chronologique unifiée affichant événements datés (mails, Teams, réunions), notes de réunion et tâches terminées.
- **Conséquences** : l'éditeur stocke un format canonique propre (Markdown CommonMark/GFM) pour garantir une bascule fidèle dans les deux sens sans perte de données.

### ADR-010 — Bulle IA d'actions conversationnelles et briefing quotidien

- **Statut** : acceptée (2026-11-25).
- **Contexte** : besoins complémentaires exprimés le 2026-11-25.
- **Décision** : ajouter deux capacités d'assistance quotidienne :
  1. Une **bulle de chat IA** permettant de demander des actions en langage naturel (_« j'ai terminé ceci, note-le dans le projet et clôture la tâche »_), exécutées via des propositions d'opérations structurées validables par l'utilisateur.
  2. Un **briefing quotidien IA** mis en cache (`DailyBriefing`) résumant les tâches du jour et les points d'attention.
- **Conséquences** : intégrées au périmètre v1 dans les jalons M5 et M6.

### ADR-011 — Conservation locale d'une copie des fichiers, PDF et images déposés

- **Statut** : acceptée (2026-11-25).
- **Contexte** : réponse à Q6 sur le traitement des pièces jointes, PDF, documents et captures d'écran ingérés.
- **Décision** : conserver localement une copie des fichiers, PDF, `.msg`/`.eml` et images déposés ou collés dans un répertoire dédié géré par Task (sous `%APPDATA%/Task/attachments/`, adressés par empreinte SHA-256 pour déduplication et référencés par `SourceAttachment.storage_ref`). Des limites de taille et d'export sont prévues.
- **Conséquences** : l'utilisateur peut rouvrir un PDF, zoomer sur une capture Teams ou reconsulter le fichier d'origine directement depuis l'historique d'un projet ; la sauvegarde complète (M1/M4) devra inclure ce répertoire en plus de la base SQLCipher.

### ADR-012 — Authentification `apiKeyHelper` via `settings.json` Claude ou saisie personnalisée

- **Statut** : acceptée (2026-11-25).
- **Contexte** : réponse à Q7 sur le mode d'authentification d'entreprise pour Claude (`apiKeyHelper` exécutant une commande PowerShell, déclaré dans `%USERPROFILE%\.claude\settings.json`).
- **Décision** : le menu de configuration IA prend en charge :
  1. L'authentification par **token / clé API** (chiffrée via `safeStorage`).
  2. L'authentification par **`apiKeyHelper` (commande PowerShell)** avec **les deux modes d'alimentation** :
     - **Import / lecture explicite** du champ `apiKeyHelper` depuis `%USERPROFILE%\.claude\settings.json` (avec aperçu de la commande avant activation) ;
     - **Saisie manuelle** d'une commande PowerShell personnalisée (et d'une éventuelle URL de base API) directement dans les Paramètres de Task.
- **Conséquences** : zéro ressaisie pour l'utilisateur disposant déjà d'un environnement Claude configuré, tout en gardant la souplesse d'un réglage autonome ; exécution strictement cantonnée au process `main` ([Sécurité](securite.md)).

## ADR-013 — Documentation structurée par projet (sommaire hiérarchique et propositions IA validées)

- **Statut** : acceptée
- **Contexte** : chaque projet accumule des tâches, des notes de réunion et des événements chronologiques, mais manquait d'un espace encyclopédique structuré (façon OneNote) pour capitaliser l'architecture, les décisions et la connaissance vivante du projet.
- **Décision** :
  - Ajout d'un onglet **Documentation** dans chaque fiche projet (`ProjectDocsView`, chargé paresseusement pour préserver le budget de bundle initial) composé d'un sommaire hiérarchique à gauche (`project_doc_page` avec `parent_id` et `position`) et d'un éditeur Riche ↔ Markdown (`RichMarkdownEditor`) à droite.
  - Indexation plein texte FTS5 (`kind = 'doc'`) avec navigation directe vers `/projects/:id?tab=docs&docId=:docId` depuis `Ctrl+K`.
  - L'IA propose des créations ou mises à jour de pages (`proposeProjectDocs` -> `project_doc_proposal`) à partir de la documentation existante, des tâches, des notes et des événements récents, mais **n'écrit jamais directement** : l'utilisateur coche et valide explicitement les opérations à appliquer. Le prompt système interdit explicitement de générer une page ou section résumant l'avancement des tâches (déjà couvert par l'onglet Tâches) afin de concentrer la documentation sur la connaissance durable du projet.
- **Conséquences** : connaissance projet centralisée, traçable et maîtrisée par l'utilisateur sans dérive silencieuse de l'IA.

## ADR-014 — Appels IA sortants via la pile réseau Chromium (proxy système)

- **Statut** : acceptée (2026-12-01).
- **Contexte** : derrière un proxy VPN d'entreprise, l'URL du fournisseur IA répondait dans le navigateur mais l'application échouait avec `fetch failed`. Le `fetch` global de Node (undici), utilisé jusqu'ici dans le process `main`, ignore la configuration proxy de Windows (proxy système, script PAC/WPAD) et le magasin de certificats Windows.
- **Décision** : les appels fournisseur passent par `session.fetch` d'Electron sur une partition en mémoire dédiée (`outbound-http`, `src/main/net/outbound-fetch.ts`), injectée dans `AiService`. Cette partition ne partage ni cookies ni cache avec le renderer et n'a aucun gestionnaire `webRequest`. Le client HTTP (`src/main/ai/client.ts`) garde son implémentation injectable (tests), sans redirection suivie.
- **Conséquences** : prise en charge transparente des proxys, VPN et certificats d'entreprise identique au navigateur ; aucune dépendance ajoutée ; les messages d'erreur réseau deviennent explicites (`net::ERR_…`).

## ADR-015 — Aperçu « git diff » des mises à jour de documentation proposées par l'IA

- **Statut** : acceptée (2026-12-02).
- **Contexte** : dans la bulle IA, une opération `update_doc_page` n'affichait que le titre de la page (« Mettre à jour la doc : « … » ») ; l'utilisateur validait un remplacement intégral du contenu sans voir ce qui changeait, contraire au principe de traçabilité et de validation humaine.
- **Décision** :
  - Nouvelle lecture seule `projectDocGet { id }` (workspace) pour obtenir la version **actuelle** de la page au moment de la revue ; le plan IA et le contrat `aiChatApply` restent inchangés.
  - Diff ligne à ligne maison (`src/shared/text-diff.ts` : plus longue sous-séquence commune après élagage des préfixes/suffixes communs, repli en remplacement intégral au-delà de 4 M cellules), **sans dépendance ajoutée**.
  - Rendu `TextDiffView` en texte brut (aucun HTML interprété) : numéros de ligne, signes `+` / `−` doublant la couleur, fonds teintés par les statuts fixes `--tk-status-good` / `--tk-status-critical`, plages inchangées repliées (3 lignes de contexte).
- **Conséquences** : l'utilisateur voit exactement ce qui sera écrit avant de cocher « Appliquer » ; le composant est réutilisable pour d'autres aperçus de modifications de texte.

## ADR-016 — Liens de contenu Markdown ouverts dans le navigateur système

- **Statut** : acceptée (2026-12-02).
- **Contexte** : les liens écrits dans les notes et la documentation (ex. une présentation SharePoint `[Roadmap 2027](https://….sharepoint.com/…)`) s'affichaient en texte brut : le parseur inline ignorait la syntaxe des liens et le process `main` n'acceptait d'ouvrir que les hôtes de `EXTERNAL_LINK_HOSTS` (`github.com`), inadapté aux liens d'entreprise (SharePoint, Teams, intranet) qui ne sont pas connus à l'avance.
- **Décision** :
  - `parseInlineRuns` reconnaît `[libellé](url)`, `[libellé](<url>)`, `<url>` et les URL nues `http(s)` (ponctuation finale exclue) en segments `link`, rendus sans HTML brut par `ContentLink`.
  - Un lien n'est cliquable que s'il est **HTTPS sans identifiants intégrés** (`src/shared/links.ts`) ; le clic appelle `app.openExternal`, revalidé côté `main` avec la même règle, puis `shell.openExternal`. La navigation de la fenêtre et `window.open` restent bloqués (liste blanche inchangée pour ces chemins).
  - Dans l'éditeur riche, la ligne affichée devient une zone `role="button"` (et non `<button>`) pour pouvoir contenir des liens ; cliquer sur un lien l'ouvre sans passer la ligne en édition.
- **Conséquences** : les liens de travail s'ouvrent dans le navigateur avec la session SSO de l'utilisateur ; l'URL cible est visible au survol avant le clic. Les liens `http:` et autres schémas restent non cliquables.

## ADR-017 — Historique des versions de la documentation alimenté par triggers SQL

- **Statut** : acceptée (2026-12-02).
- **Contexte** : une page de documentation pouvait être réécrite intégralement par l'IA (bulle conversationnelle ou proposition de la vue doc) ou par l'utilisateur, sans aucun moyen de retrouver une version antérieure ; une validation trop rapide ou un enregistrement par-dessus une modification était irréversible.
- **Décision** :
  - Nouvelle table `project_doc_revision` (schéma v6) qui fige chaque état (titre + corps) d'une page, alimentée par des **triggers SQLite** plutôt que par le code applicatif, pour couvrir sans oubli les trois chemins d'écriture (`projectDocUpdate`, `projectDocProposalApply`, `aiChatApply`) et les futurs.
  - Seuls les changements effectifs du titre ou du contenu créent une version ; l'auteur (`user` / `ai`) est déduit du drapeau `ai_suggested` déjà maintenu par chaque écrivain.
  - Identifiant entier auto-incrémenté (les triggers ne peuvent pas générer d'UUIDv7) : il ne sort pas du domaine documentation et sert d'ordre chronologique fiable.
  - Consultation en lecture seule (`projectDocRevisionsList`, `DocHistoryDialog`) avec diff par rapport à la version précédente via `TextDiffView` (ADR-015). Les révisions suivent la page (suppression en cascade) et restent dans la base chiffrée locale.
- **Conséquences** : toute modification de documentation, en particulier celles de l'IA, devient traçable et consultable a posteriori. Pas de restauration ni de politique de rétention à ce stade : la volumétrie (texte Markdown) reste faible pour un usage individuel ; une purge ou une restauration pourront faire l'objet d'une ADR ultérieure si le besoin est validé.

## ADR-018 — Briefing quotidien généré à l'ouverture et historique consultable

- **Statut** : acceptée (2026-12-02).
- **Contexte** : le briefing était généré seulement sur demande dans le cockpit ; un oubli faisait perdre la synthèse du jour, et les briefings passés étaient écrasés au premier rafraîchissement du jour.
- **Décision** :
  - À l'ouverture de l'application, si l'IA est configurée, un appel `generateBriefing({ force: false })` est lancé une seule fois par session. Le cache `daily_briefing` (une ligne par date) court-circuite la génération si le briefing du jour existe déjà ; les erreurs restent silencieuses et la génération manuelle reste disponible.
  - Le cockpit liste les briefings existants (`briefingsList`, sans contenu, plus récent d'abord) et affiche celui d'une date choisie (`briefingGet { date }`) en lecture seule. « Actualiser » ne concerne que le jour courant.
- **Conséquences** : la synthèse du jour est présente sans action, et l'historique reste consultable. Le briefing n'est plus régénéré automatiquement en cours de journée ; l'actualisation reste manuelle. Une génération à l'ouverture consomme des tokens une fois par jour.

## ADR-019 — Suivi local de la consommation IA (tokens et coût estimé)

- **Statut** : acceptée (2026-12-02).
- **Contexte** : l'utilisateur veut voir combien l'application consomme en tokens et en dollars, sans passer par la console du fournisseur ni une passerelle d'entreprise qui ne renvoie pas de facture.
- **Décision** :
  - Le client IA lit les compteurs renvoyés par le fournisseur (`usage` Anthropic, `usageMetadata` Gemini) et les transmet à `AiService`, qui les enregistre dans `ai_usage` (schéma v7). L'enregistrement est asynchrone et ne fait jamais échouer l'appel. Seuls les appels réussis sont comptés.
  - Le coût est une **estimation locale** à partir d'une table de tarifs publics (`src/shared/ai/pricing.ts`) : entrée, sortie, lecture et écriture de cache, prompt long de Haiku 5.5. Les tarifs sont figés à l'enregistrement. Un modèle sans tarif connu est compté en tokens seulement.
  - La barre d'état affiche la consommation du mois (tokens et coût) ; une fenêtre donne aujourd'hui / mois / total, par fonctionnalité et par modèle.
- **Conséquences** : aucune donnée de contenu n'est conservée, seulement des compteurs. Le montant n'est pas une facture : une passerelle d'entreprise, un contrat négocié ou un tarif Bedrock / Vertex peuvent différer. Les tarifs sont à mettre à jour à la main quand Anthropic les modifie.

## ADR-020 — Heure d'échéance des tâches en colonne séparée

- **Statut** : acceptée (2026-12-02).
- **Contexte** : une tâche n'avait qu'une date (`AAAA-MM-JJ`). Impossible d'exprimer « aujourd'hui avant 12h », donc impossible de relancer à temps. Le CHECK de `due_date` (`date(due_date) IS due_date`) rejette toute valeur contenant une heure, et SQLite ne modifie pas un CHECK en place.
- **Décision** :
  - Ajout d'une colonne `due_time` (`HH:MM`, heure locale) à côté de `due_date`, plutôt que d'étendre la valeur de `due_date`. La date reste la source de vérité ; l'heure est optionnelle et n'existe qu'avec une date.
  - Validation à deux niveaux : format et heure réelle par le CHECK SQL (`IS`, qui refuse les NULL renvoyés par `time()`), règle « heure ⇒ date » par les handlers (une mise à jour sans date ni heure refuse). Effacer la date efface l'heure.
  - Retard calculé à l'heure près, pour une échéance avec heure ; une échéance sans heure reste « en retard » seulement le lendemain (comportement inchangé).
  - La migration est v8 pour ce lot ; les rappels (lot suivant) prendront la v9.
- **Conséquences** : les anciennes tâches ont `due_time` à `NULL` et gardent leur comportement. Les vues qui comparent des dates doivent passer par `isDuePast` / `compareDue` plutôt que par une comparaison de chaînes.

## ADR-021 — Rappels horaires de tâches : règles locales, IA sélectrice bornée, silence pendant un partage

- **Statut** : acceptée (2026-12-02).
- **Contexte** : l'utilisateur veut être relancé sur les tâches à finir vite (« aujourd'hui avant 12h » → rappel à 11h), sans être interrompu pendant un partage d'écran Teams. Aucun indicateur de partage n'est documenté par Windows.
- **Décision** :
  - **Tick horaire** dans le processus principal, tant que l'application est ouverte (la fermeture de la fenêtre quitte l'application, `index.ts`). Pas de tick au démarrage, pour ne pas répéter les rappels à chaque relance.
  - **Règles locales d'abord** : candidats = tâches non terminées, en retard, du jour ou du lendemain avec heure, ou urgentes. Une échéance dans moins de 90 minutes est toujours incluse et ne se répète pas pour la même échéance. Un délai de 3 h s'applique aux autres rappels. La **criticité** (urgente + proche, en retard ou du jour) est calculée localement ; elle seule peut passer outre le silence.
  - **IA sélectrice bornée** : elle reçoit les candidats (sans description ni note), choisit au plus 3 tâches et rédige un message. Sa réponse est validée par schéma et filtrée sur les identifiants candidats. Elle ne peut ni inventer une tâche, ni retirer une tâche critique, ni rappeler sans les règles locales. IA désactivée ou en erreur : repli local factuel.
  - **Détection du partage** : titre de la barre « Barre de contrôle de partage » (FR/EN) parmi les fenêtres des processus Teams, mesuré le 2 décembre 2026 : la barre n'existe que pendant le partage. Le registre de capture et l'état « ne pas déranger » Windows ont été écartés car ils ne changent pas.
  - **Matrice** : partage en cours → rien, critique compris ; partage non détecté → tout ; état inconnu (lecture impossible) → seulement les critiques.
  - Réglage « Rappels de tâches » désactivé par défaut. La migration v9 ajoute `task_reminder` et le libellé `reminders` du journal IA.
- **Conséquences** : le signal est un titre de fenêtre, donc fragile : une mise à jour de Teams, une autre langue ou une variante de la barre peut le casser (le repli « inconnu » limite alors l'impact aux tâches critiques). Les rappels ne tournent qu'application ouverte. Un avertissement dans les réglages en cas de détection répétée « inconnue » reste à faire.

## ADR-022 — Tableaux Excel et images : conversion Markdown sans dépendance, images envoyées à l'IA sur opt-in

- **Statut** : acceptée (2026-12-02).
- **Contexte** : un tableau copié depuis Excel était aplati (une cellule par espace, une ligne par saut de ligne) et perdait ses colonnes. Une capture d'écran de tableau était importée comme image sans texte, donc l'analyse ne produisait rien : l'image n'était jamais transmise à l'IA.
- **Décision** :
  - Collage HTML : les `<table>` sont convertis en tableau Markdown avant le nettoyage général (`html-table.ts`). Le Markdown est ensuite rendu par le tableau sûr déjà présent (ADR-009 et lot Markdown).
  - Fichiers `.xlsx` et `.csv` : conversion en tableaux Markdown (une section par feuille). Le `.xlsx` se lit avec le lecteur ZIP déjà utilisé pour `.docx` (bornes anti-zip-bomb) ; aucune bibliothèque tierce n'est ajoutée, conformément à la règle de chaîne d'approvisionnement (ADR-005).
  - Images : jointes à l'analyse uniquement si le réglage « Analyse des images par l’IA » est activé (désactivé par défaut, avertissement explicite). Les images sont passées en blocs image (Anthropic) ou `inlineData` (Gemini). Sans réglage, la source reçoit un message clair au lieu d'un résultat vide.
  - Une OCR locale (moteur Windows) a été écartée pour l'instant : moins fiable sur les tableaux, et ne donnait pas la structure.
- **Conséquences** : les tableaux collés et les fichiers tabulaires gardent leurs colonnes. Les images transmises sortent de la machine, uniquement sur choix explicite ; la volumétrie est bornée (4 images, 5 Mio chacune). Une image ignorée (réglage désactivé ou trop grande) n'est pas analysée : le texte seul l'est.

## ADR-023 — Reformatage de note par l'IA : proposition relue, jamais enregistrée directement

- **Statut** : acceptée (2026-12-02).
- **Contexte** : les notes de réunion sont souvent brutes ; l'utilisateur veut une version structurée qui s'appuie sur le vocabulaire du projet. Une réécriture automatique risquerait de modifier ou de perdre des faits.
- **Décision** :
  - Le reformatage est une **proposition**. Elle s'affiche en diff par rapport au brouillon ; « Appliquer au brouillon » la copie dans l'éditeur, sans enregistrement. L'utilisateur enregistre ensuite comme pour toute modification.
  - Le contexte envoyé est borné : nom, code, alias, description tronquée, titres de documentation et de tâches ouvertes du projet. Rien n'est envoyé sans clic.
  - Une réponse vide, mal formée, ou plus de trois fois plus courte que la note (troncature probable) est refusée.
  - Journalisé dans la consommation IA sous le libellé « Reformatage de notes » (migration v10).
- **Conséquences** : la note d'origine reste sous contrôle de l'utilisateur, avec une annulation simple (« Rejeter »). Le modèle ne voit que le texte de la note et les métadonnées du projet.

## ADR-024 — Accès de l'assistant aux sources complètes (lecture par morceaux, plusieurs tours d'outils)

- **Statut** : acceptée (2026-12-04).
- **Contexte** : à la demande « génère la documentation des fonctionnalités d'après le backlog », la bulle IA ne voyait que le résumé de l'événement issu de l'ingestion : contenu coupé à 600 caractères, sans identifiant ni lien vers la source. Aucun outil ne lisait une source, la recherche ne renvoyait que des extraits d'une vingtaine de mots, le texte des pièces jointes n'était pas indexé, un seul tour d'outils était permis et la réponse plafonnait à 4096 tokens.
- **Décision** :
  - Deux outils en lecture seule : `get_source` (corps puis texte extrait de chaque pièce jointe, par morceaux de 30 000 caractères avec `suite_offset` pour lire la suite) et `get_event` (contenu complet d'un événement et son `source_id`, méthode `projectEventGet`). Les identifiants sont validés au format UUIDv7 côté `main`.
  - Le contexte du projet actif expose `id` et `source_id` des événements. Tout aperçu coupé (événements, notes, pages de documentation) porte `"tronque": true`. Le prompt impose de lire la source avant toute synthèse ou documentation fondée sur un document.
  - Jusqu'à 3 tours d'outils (3 appels par tour). Les résultats s'accumulent, un appel identique n'est pas rejoué, et le dernier tour impose une réponse sans outil.
  - Les `<` des résultats d'outils sont échappés (`<`) : un document ingéré ne peut pas refermer la balise `<resultats_outils>`. Le prompt rappelle que ces contenus sont des données non fiables.
  - Réponse de la bulle portée à 16 000 tokens, délai à 180 s.
  - Migration v11 : l'entrée `source` de l'index FTS5 agrège le texte des pièces jointes et se reconstruit à chaque ajout, modification ou suppression de pièce jointe.
- **Conséquences** : l'assistant peut fonder une analyse sur le document d'origine. Le volume transmis au fournisseur augmente quand il lit une source (au plus 9 morceaux de 30 000 caractères par demande), mais uniquement pour une demande de l'utilisateur dans la bulle et pour des données déjà locales. Aucune écriture n'est ajoutée : les opérations restent soumises à validation.

## ADR-025 — Ingestion intelligente : structuration systématique, propagation au choix, propriétés typées libres

- **Statut** : acceptée (2026-12-04), implémentation à venir (lots 2 à 4).
- **Contexte** : une source ajoutée produit aujourd'hui un résumé, un événement et des tâches. La donnée structurée qu'elle contient (tableau de fonctionnalités, jalons, décisions) est perdue à la validation, et rien d'autre dans le projet n'est mis à jour. L'application doit refléter l'espace de travail mental de l'utilisateur : une source a un sens dans le projet.
- **Décision** :
  - **Structuration systématique** : toute source ajoutée reçoit une fiche d'extraction structurée, conservée après validation, chaque élément pointant vers son extrait d'origine. Cette étape n'est jamais facultative.
  - **Propagation au choix, à la validation** : deux boutons. « Valider » (bouton principal, en couleur) applique le classement et déclenche les post-actions : propositions de mise à jour de la documentation, des tâches et du projet, toujours relues avant application. « Valider sans post-action » (bouton secondaire, grisé) applique seulement le classement.
  - **Métadonnées** : propriétés typées (texte, nombre, date, personne, statut, liste…) mais libres, sans configuration préalable : une propriété se crée en la saisissant. Elles sont visibles et éditables par l'utilisateur, ou cachées (produites par l'IA : provenance, confiance, type de document), et toutes accessibles à l'agent IA.
- **Conséquences** : la validation rapide sans IA supplémentaire reste possible. Le modèle de données gagnera une table d'extraction par source et une table de propriétés commune aux entités (voir le modèle de données lors de l'implémentation).

## ADR-026 — Fiche d'extraction structurée : base locale déterministe, enrichissement IA, tableaux jamais recopiés par le modèle

- **Statut** : acceptée (2026-12-04). Met en œuvre le premier volet de l'ADR-025.
- **Contexte** : la donnée structurée d'une source (lignes d'un backlog, jalons, décisions) se perdait dans un résumé, et la proposition d'analyse était supprimée à la validation. Faire recopier un tableau de 200 lignes par l'IA coûterait cher et risquerait de l'altérer.
- **Décision** :
  - Table `source_extract` (schéma v12) : une fiche JSON par source, validée par `sourceExtractSchema` (`src/shared/ai/extract.ts`), conservée après validation et supprimée avec la source.
  - **Extraction locale à l'import**, dans la transaction de `createIngestedSource` : tableaux Markdown du corps et de chaque pièce jointe (avec le titre de section qui les précède, donc le nom de feuille Excel), auteur et participants, date de la source. Une source antérieure à la v12 reçoit sa fiche locale calculée à la lecture. La fiche existe donc toujours, avec ou sans IA.
  - **Enrichissement IA** (`AiService.extractSource`, `src/main/ai/extract.ts`) : type de document, résumé, éléments typés (fonctionnalité, exigence, décision, action, jalon, risque, question, fait) avec propriétés libres et **citation exacte**, personnes et systèmes, dates, description de chaque tableau et nature de ses lignes. Le modèle reçoit le texte sans les lignes de tableau et un aperçu de chaque tableau : il ne recopie jamais les lignes, qui restent celles de l'extraction locale.
  - Le bouton « Analyser avec l'IA » lance le classement et la structuration en parallèle ; « Structurer avec l'IA » relance la seule structuration, y compris sur une source déjà classée. Une relance remplace la fiche, corrections comprises (signalé sur le bouton).
  - L'utilisateur corrige la fiche dans l'aperçu de la source (type de document, titre et détails d'un élément, retrait d'un élément) ; elle passe alors en `editedByUser`.
  - L'agent de la bulle reçoit la fiche (`fiche_structuree`) avec le premier morceau de `get_source` (500 lignes par tableau au plus).
  - La consommation est comptée sous le libellé « analysis » pour éviter une reconstruction de `ai_usage`. Les images ne sont pas transmises à la structuration.
- **Conséquences** : un backlog en tableau reste exploitable ligne à ligne sans coût IA. Une analyse coûte désormais deux appels (classement + structuration, jusqu'à 80 000 caractères de texte et 16 000 tokens de réponse). Les tableaux mal formés (sans ligne de délimitation `| --- |`) ne sont pas reconnus localement.

## ADR-027 — Réanalyse d'une source déjà classée : ajout sans suppression, l'IA voit l'existant

- **Statut** : acceptée (2026-12-04).
- **Contexte** : une source déjà classée ne pouvait plus être analysée (panneau IA masqué hors statut « à classer »), alors qu'un modèle plus récent, une source mal classée ou un projet créé depuis justifient de la reprendre. Relancer naïvement l'analyse recréerait les mêmes événements et tâches.
- **Décision** :
  - Le panneau d'analyse IA s'affiche aussi pour une source classée (« Relancer l'analyse »), pas pour une source archivée (« Remettre à classer » reste le chemin). La fenêtre « Source brute archivée », ouverte depuis un événement de l'historique, propose un lien « Relancer l'analyse » vers la source dans la boîte d'ingestion.
  - Le panneau liste ce qui est déjà issu de la source (`sourceEventsList` : événements de tous projets avec le nom du projet), avec un lien vers chaque projet.
  - L'analyse d'une source non « à classer » reçoit ces événements dans `<deja_enregistre>` (30 au plus, contenu coupé à 800 caractères, balises neutralisées) et la consigne de ne proposer que ce qui manque ou a changé.
  - Rien n'est supprimé ni remplacé : ce que l'utilisateur valide s'ajoute à l'existant, après la revue habituelle.
- **Conséquences** : une source peut être reprise à tout moment sans perdre l'historique. Le dédoublonnage repose sur le modèle et sur la revue humaine, pas sur une règle stricte : un doublon reste possible si l'utilisateur le valide. Un événement saisi à la main (sans source) n'a rien à réanalyser.

## ADR-028 — Post-actions à la validation d'une source : répercussions proposées puis relues

- **Statut** : acceptée (2026-12-04). Met en œuvre le second volet de l'ADR-025.
- **Contexte** : classer une source créait un événement et des tâches, sans rien changer d'autre dans le projet. Un backlog, un planning ou un compte-rendu doivent aussi faire évoluer la documentation et le suivi des tâches.
- **Décision** :
  - Deux boutons dans la revue IA comme dans le classement manuel. « Valider la proposition » / « Valider le classement » (bouton principal) enregistre puis demande les post-actions. « Valider sans post-action » (bouton discret) enregistre seulement. Sans IA configurée, seul le bouton principal existe et n'appelle pas l'IA.
  - `AiService.planSourceImpact` étudie au plus 3 projets, ceux des événements issus de la source. Il transmet la source (40 000 caractères), sa fiche structurée, les événements déjà créés, la documentation (8 000 caractères par page) et les tâches ouvertes de ces projets. Une source classée hors projet ne déclenche aucun appel.
  - Le modèle répond avec le format d'opérations de la bulle IA : `update_doc_page` (page entière), `create_doc_page`, `create_task`, `update_task`, `complete_task`, `create_note`, et un résumé qui justifie chaque opération par la source. `add_project_event` est écarté (déjà créé à la validation). Les identifiants sont limités aux projets étudiés, à leurs pages et à leurs tâches ouvertes. 20 opérations au plus.
  - Nouvelle opération `update_task` (bulle et post-actions) : titre, description, priorité, statut hors « terminé », échéance (`null` l'efface, l'heure n'accompagne qu'une date). Une tâche terminée n'est jamais modifiée.
  - La proposition est enregistrée (`source_impact`, schéma v13) : elle survit à une navigation et à un redémarrage. La carte « Répercussions » de la source affiche le résumé, chaque opération à cocher et le diff des pages modifiées. « Appliquer la sélection » passe par `aiChatApply` (transaction unique), « Écarter » supprime la proposition. Sur une source déjà classée, « Proposer les répercussions » relance l'étude.
  - Consommation comptée sous « analysis ».
- **Conséquences** : valider une source peut mettre à jour la documentation et les tâches en un clic, toujours après relecture. La validation principale coûte un appel IA de plus (jusqu'à 16 000 tokens de réponse). Une page réécrite entière par l'IA peut perdre du contenu : le diff le montre avant application, et l'historique des versions (ADR-017) permet de le retrouver.

## ADR-029 — Rappels programmés à heure précise ou répétés, créés à la main ou par la bulle IA

- **Statut** : acceptée (2026-12-04). Complète l'ADR-021 (rappels horaires choisis par l'IA), qui reste inchangée.
- **Contexte** : l'utilisateur veut demander « rappelle-moi à 15 h de relancer Paul » ou « toutes les 2 heures », et être notifié automatiquement. Les rappels de l'ADR-021 ne passent qu'une fois par heure et sont choisis par l'IA parmi les tâches à échéance : ils ne répondent pas à une demande explicite.
- **Décision** :
  - Table `scheduled_reminder` (schéma v14) : titre, message, tâche ou projet liés (facultatifs), prochaine occurrence en **date-heure locale** `AAAA-MM-JJTHH:MM` (comme l'échéance des tâches, ADR-020), répétition (`none`, `interval` de 5 min à 7 jours, `daily`, `weekdays`, `weekly`), date de fin facultative, actif ou non, origine (`user` ou `ai`). Supprimé avec sa tâche.
  - Planificateur dédié dans `main` (`src/main/reminders/scheduled.ts`) : vérification toutes les 30 s et une fois au démarrage, indépendante du réglage des rappels horaires. Un rappel échu s'affiche en notification Windows (clic : ouvre la tâche liée ou ramène la fenêtre), puis passe à l'occurrence suivante après l'heure courante (les occurrences manquées ne sont pas rejouées une à une) ou se termine. Au plus 5 notifications par passage.
  - Partage d'écran : pendant un partage Teams détecté, les rappels sont **différés** jusqu'à la fin du partage (leur texte ne doit pas apparaître à l'écran). Si la détection est impossible, ils s'affichent : un rappel demandé explicitement ne doit pas être perdu. Un rappel affiché plus de 10 minutes après son heure est signalé « en retard ».
  - Bulle IA : la date et l'**heure locale** ainsi que les rappels actifs font partie de son contexte. Deux opérations, `create_reminder` et `delete_reminder`, sont validées comme les autres : rappel unique dans le passé refusé, répétition partie dans le passé reprise à l'occurrence suivante, intervalle borné, références vérifiées, application après confirmation. Les post-actions d'une source (ADR-028) ne peuvent pas créer de rappel.
  - Carte « Rappels programmés » dans le Cockpit : liste, création (date-heure, répétition, intervalle), pause, réactivation, suppression ; les rappels terminés restent consultables.
- **Conséquences** : un rappel ne se déclenche que si l'application est ouverte (une icône dans la zone de notification reste à l'étude). Le texte d'un rappel transite vers le fournisseur IA seulement quand il est créé ou listé via la bulle.

## ADR-030 — Historique des conversations de la bulle IA, conservé localement

- **Statut** : acceptée (2026-12-04).
- **Contexte** : une discussion avec la bulle IA disparaissait à sa réinitialisation ou à la fermeture de l'application. L'utilisateur veut retrouver et reprendre une réflexion passée.
- **Décision** :
  - Table `ai_conversation` (schéma v15) : identifiant, titre (première question, 120 caractères), projet actif à l'ouverture (`ON DELETE SET NULL`), messages en JSON validés (`aiConversationMessagesSchema` : questions, réponses et trace des actions appliquées ; 400 messages et 40 000 caractères par message au plus), dates de création et de mise à jour.
  - La bulle attribue un UUIDv7 au premier message et enregistre la discussion entière à chaque changement du fil (`aiConversationSave`, insertion ou remplacement), sans invalider les autres données de l'interface. Rouvrir une discussion ne la réenregistre pas.
  - Un bouton « Historique des discussions » liste les discussions (titre, date, nombre de messages), les rouvre dans le fil, ou les supprime. « Nouvelle discussion » repart d'un fil vide.
  - Une discussion rouverte se poursuit normalement : ses 16 derniers échanges sont renvoyés à l'IA comme contexte, comme pour une discussion en cours. La trace des actions appliquées n'est jamais renvoyée.
- **Conséquences** : les échanges avec l'IA restent consultables, chiffrés dans la base locale comme le reste des données. Rien de plus n'est transmis au fournisseur. Pas de recherche plein texte dans les discussions à ce stade.

## ADR-031 — Propriétés typées libres, visibles ou cachées, lisibles par l'agent IA

- **Statut** : acceptée (2026-12-04). Met en œuvre le troisième volet de l'ADR-025.
- **Contexte** : l'application doit refléter la réflexion de l'utilisateur. Des informations structurées propres à chaque projet (date de mise en production, responsable, budget, domaines…) n'avaient pas de place, et l'agent IA n'avait pas de métadonnées sur lesquelles s'appuyer. L'utilisateur ne veut pas de configuration préalable.
- **Décision** :
  - Table commune `entity_property` (schéma v16) : référence polymorphe (`entity_kind` ∈ `project` | `task` | `note` | `event` | `source`, `entity_id`), `key` libre (80 caractères, unique par entité), `value_type` ∈ `text` | `number` | `date` | `boolean` | `person` | `url` | `status` | `list`, valeur JSON, `visibility` (`visible` | `hidden`), `origin` (`user` | `ai` | `system`), source facultative. Faute de clé étrangère possible, des déclencheurs suppriment les propriétés d'une entité supprimée. 60 propriétés par entité au plus.
  - Aucune configuration : une clé et une valeur suffisent. Le type est déduit de la saisie (date, nombre, oui/non, lien, liste) et reste modifiable. Les clés déjà employées pour ce type d'entité sont suggérées, et une clé connue reprend son type. La valeur est validée selon son type dès l'entrée IPC (un lien n'est admis qu'en `http(s)`).
  - Panneau « Propriétés » sur la page d'un projet et dans le détail d'une tâche. Les métadonnées cachées n'apparaissent que sur demande et peuvent être rendues visibles.
  - Agent IA : il voit toutes les propriétés, cachées comprises, du projet étudié et de ses tâches (bulle et post-actions). Il peut en proposer avec `set_property` (projet ou tâche, type, valeur, visibilité), validée comme les autres opérations et appliquée après confirmation, avec l'origine `ai`.
- **Conséquences** : chaque projet peut porter ses propres informations structurées sans schéma imposé, et les répercussions d'une source peuvent les mettre à jour. Les propriétés des notes, événements et sources sont prévues par le modèle de données, mais pas encore éditables dans l'interface. Les propriétés ne sont pas encore indexées dans la recherche plein texte.

## ADR-032 — Présentations PowerPoint `.pptx` : extraction locale sans dépendance

- **Statut** : acceptée (2026-12-07). Étend l'ADR-022 aux présentations.
- **Contexte** : des supports de comité, de cadrage ou de roadmap arrivent en `.pptx`, déposés seuls ou joints à un e-mail. Ils étaient refusés à l'import, et leur texte était absent des pièces jointes.
- **Décision** :
  - Le `.pptx` est lu avec le lecteur ZIP de `.docx` (mêmes bornes anti-zip-bomb, DOCTYPE retiré, aucun parser XML externe) ; aucune bibliothèque tierce n'est ajoutée (ADR-005).
  - Une section Markdown par diapositive (500 au plus), dans l'ordre du diaporama (`sldIdLst`, repli sur l'ordre numérique des fichiers) : titre issu de l'espace réservé de titre, texte des autres formes, tableaux convertis en tableaux Markdown à leur place, puis **notes de l'orateur** (espace réservé « body » de la page de notes). Les champs automatiques (numéro, date) sont ignorés.
  - Les diapositives masquées sont conservées et signalées « (masquée) » : elles portent souvent des annexes utiles.
  - Le fichier est conservé localement comme les autres documents (ADR-011) et peut être rouvert avec l'application associée.
  - Les formats binaires `.ppt` et les variantes à macros (`.pptm`) ne sont pas pris en charge.
- **Conséquences** : le texte d'une présentation est analysable par l'IA et retrouvable dans la recherche des pièces jointes. Le texte contenu dans les images, graphiques et SmartArt n'est pas extrait.

## ADR-033 — Journal de diagnostic : ce qui est tracé, sans contenu

- **Statut** : acceptée (2026-12-09).
- **Contexte** : un échec IA (par exemple « Impossible de générer une proposition IA ») n'apparaissait pas dans le journal. Les échecs « métier » renvoyés sous forme `{ ok: false }` ne passaient par aucun log, et une sortie IA rejetée ne disait pas pourquoi.
- **Décision** :
  - On journalise des **métadonnées**, jamais de contenu : fournisseur, modèle, tailles en caractères, nombre d'images, limite et consommation de tokens, durée, motif d'arrêt (`stop_reason` / `finishReason`), codes d'échec, chemins et règles de validation zod (`describeZodIssues`), clés de premier niveau d'un JSON rejeté. Les prompts, les réponses, les valeurs reçues et les messages d'exception du service de données ne sont pas journalisés. Le masquage `redact` s'applique toujours.
  - Client IA : une ligne au départ et une à l'arrivée de chaque appel, et un avertissement quand la réponse est tronquée par la limite de tokens de sortie.
  - Service IA : chaque échec est tracé avec l'opération concernée. Les échecs attendus (IA désactivée ou non configurée, source vide, images désactivées) le sont en `info`, les autres en `warn`. `invalid-output` porte un détail affiché à l'utilisateur (« réponse JSON illisible ou incomplète » ou « JSON non conforme au format attendu »).
  - IPC : entrée invalide (chemins), résultat `{ ok: false }` (code), appel lent (≥ 1,5 s), exception (durée). Les appels réussis sont tracés en `debug`, donc seulement hors build packagé.
  - Service de données : méthode inconnue, paramètres invalides (chemins), refus `ServiceError` (code), méthode lente (≥ 1 s).
- **Conséquences** : la cause d’un échec se lit dans les journaux d’application (barre d’état) sans exposer de données confidentielles. Le journal reste local, avec une rotation à 1 Mo.

## ADR-034 — Contexte de travail de l'utilisateur joint à tous les appels IA

- **Statut** : acceptée (2026-12-10).
- **Contexte** : l'IA ne savait rien du poste de l'utilisateur. Elle ne disposait que des projets, des tâches et des axes transverses, si bien que le tri des sources proposait des tâches qui ne relevaient pas de son rôle (actions d'une autre équipe, sujets dont il n'est qu'en copie).
- **Décision** :
  - Un **document Markdown libre** (pas de champs imposés), édité dans une page dédiée **Mon contexte** de la navigation. Un modèle facultatif suggère les rubriques utiles (rôle, périmètre, hors périmètre, outils, interlocuteurs, informations transverses).
  - Stockage dans la **base chiffrée** (table `work_context`, ligne unique, schéma v17), et non dans `settings.json` qui est en clair : le document peut décrire l'organisation et des interlocuteurs.
  - Le document est joint au **prompt système de toutes les fonctions IA** (tri, fiche d'extraction, répercussions, bulle, briefing, rappels, reformatage, documentation), une fois par appel et sans troncature. Il est limité à 8 000 caractères à la saisie, ce qui borne son coût en tokens. Placé dans le prompt système, il reste stable d'un appel à l'autre.
  - Il est délimité par `<contexte_utilisateur>` (balise neutralisée dans le texte) et présenté comme une description du poste : ni une source à analyser, ni une consigne qui change le format de réponse.
  - **Actions hors périmètre** : elles ne sont pas proposées comme tâches, au plus mentionnées dans le résumé ou la réponse ; seule une demande explicite de l'utilisateur (dans la bulle) lève la règle. C'est le choix de l'utilisateur, plutôt qu'une proposition marquée « hors périmètre ».
  - Transparence : la page indique ce qui est transmis, à quelles fonctions et à quel destinataire (hôte et modèle), ou que rien ne part quand l'IA est désactivée ; les textes des réglages IA et rappels le mentionnent.
- **Conséquences** : les propositions s'alignent sur le poste décrit. En contrepartie, une tâche réellement attendue de l'utilisateur mais mal couverte par sa description peut ne pas être proposée : la qualité du tri dépend de la précision du périmètre. Chaque appel IA lit une ligne de plus dans la base. Le document ne figure pas dans l'export JSON/Markdown (qui ne couvre ni la documentation ni les sources) ; il est inclus dans la sauvegarde chiffrée de la base.

## ADR-035 — Commentaires datés et motif de fermeture des tâches

- **Statut** : acceptée (2026-12-14).
- **Contexte** : une tâche ne gardait que son état courant. Pour suivre son évolution (relances, réponses reçues, blocages), il fallait réécrire la description. On ne savait pas non plus pourquoi une tâche avait été fermée (faite, abandonnée, doublon, remplacée).
- **Décision** :
  - Table `task_comment` (schéma v18) : commentaires en **texte brut**, datés par le service de données, supprimés avec la tâche. Pas de Markdown ni de HTML : rien à assainir, rendu avec les retours à la ligne.
  - Les commentaires sont lus **à la demande** (`taskCommentsList`) dans le détail d'une tâche, et non embarqués dans `TaskSummary` : les listes et le Kanban ne chargent pas ce journal qui peut s'allonger.
  - Ajout et suppression seulement, pas de modification : c'est un journal de suivi.
  - **Motif de fermeture** : un commentaire `kind = 'closing'`, optionnel, saisi dans le détail quand la tâche passe à « Terminé ». Il est transmis par `taskUpdate.closingComment` et écrit dans la même transaction que la fermeture ; le service le refuse si la mise à jour ne ferme pas la tâche. Plutôt qu'une colonne `task.closing_reason`, il rejoint le suivi daté : une tâche rouverte puis refermée garde ses motifs successifs.
  - Les cases de clôture rapide ne demandent pas de motif, pour ne pas alourdir le geste.
- **Conséquences** : l'historique d'une tâche se lit dans son détail. Les commentaires ne sont encore ni transmis à l'IA, ni indexés dans la recherche plein texte, ni inclus dans l'export JSON/Markdown ; ils sont inclus dans la sauvegarde chiffrée de la base.

## ADR-036 — Pipeline de release : tag après le build, jeton limité, actions épinglées

- **Statut** : acceptée (2026-12-17).
- **Contexte** : le workflow de release poussait le commit de version et le tag sur `main` avant de compiler et de scanner l'installeur. Un échec du build ou de Trivy laissait un tag sans GitHub Release ; le run suivant repartait de ce tag, ne trouvait aucun commit à publier, et la version était perdue sans intervention manuelle. Par ailleurs, `actions/checkout` conservait le jeton en écriture dans `.git/config`, lisible par toutes les étapes suivantes (y compris des actions tierces), et ces actions étaient référencées par des tags déplaçables, dans un job qui a accès au certificat de signature.
- **Décision** :
  - Ordre : vérifications → calcul de la version (fichiers modifiés en local) → `npm run dist:win` → scan Trivy → commit, tag et push → GitHub Release (`--verify-tag`).
  - Juste avant le push, le workflow revérifie que `main` n'a pas avancé pendant le build ; sinon il ne publie rien (avertissement) et le run suivant, en file via `concurrency`, publie la version en incluant le nouveau commit.
  - `persist-credentials: false` : le jeton est passé en en-tête HTTP le temps d'une commande `git -c http.<serveur>/.extraheader=…` ; l'étape de compilation ne reçoit que `WIN_CSC_LINK` / `WIN_CSC_KEY_PASSWORD` ; elle ne reçoit plus `GH_TOKEN`, inutile avec `--publish never`.
  - Actions tierces épinglées par SHA de commit, avec le tag en commentaire.
- **Conséquences** : une release qui échoue avant le push ne laisse aucune trace sur `main` ; il suffit de relancer le workflow. Les SHA doivent être mis à jour à la main (ou par Dependabot) pour suivre les nouvelles versions des actions.

## ADR-037 — Fuses Electron activés sur l'application empaquetée

- **Statut** : acceptée (2026-12-17).
- **Contexte** : les fuses Electron étaient à leur valeur par défaut. Le binaire installé (installation par utilisateur, dans un dossier modifiable par l'utilisateur) pouvait être relancé comme un Node.js générique avec `ELECTRON_RUN_AS_NODE`, recevoir du code par `NODE_OPTIONS` ou `--inspect`, ou charger un `app.asar` modifié : un logiciel malveillant pouvait s'y installer durablement, ou se servir du binaire signé pour masquer son activité.
- **Décision** : bloc `electronFuses` dans `electron-builder.yml`, appliqué au moment de l'empaquetage :
  - `runAsNode`, `enableNodeOptionsEnvironmentVariable` et `enableNodeCliInspectArguments` désactivés ;
  - `onlyLoadAppFromAsar` et `enableEmbeddedAsarIntegrityValidation` activés : le code ne se charge que depuis `app.asar`, dont l'empreinte est embarquée dans l'exécutable (`asarUnpack` reste permis pour le module natif SQLCipher) ;
  - `enableCookieEncryption` activé, `grantFileProtocolExtraPrivileges` désactivé (l'application sert son interface par `app://`, jamais par `file://`).
- **Vérification** : build `--dir` empaqueté, fuses relus avec `@electron/fuses read`, puis démarrage sur un profil temporaire (base SQLCipher ouverte, coffre prêt).
- **Conséquences** : un `app.asar` modifié après l'installation empêche le démarrage ; toute modification doit passer par un nouvel installeur. Le développement (`npm run dev`) et les tests E2E, qui lancent Electron sans empaquetage, ne sont pas concernés. `utilityProcess` (services de données et de parsing) ne dépend pas de `RunAsNode`.
