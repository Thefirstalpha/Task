# Vision

## En une phrase

**Task** est un **poste de commandement personnel** sous Windows (Electron + React, local et chiffré par session) qui réunit au même endroit **notes de réunion**, **e-mails Outlook**, **échanges Teams**, **tâches planifiées** et **historique chronologique** — organisés par **projets**, par **tâches autonomes** et par **axes transverses**, avec une IA assistante pour ingérer, découper, résumer et agir sous validation humaine.

## Le problème

Dans un quotidien professionnel où de nombreux projets avancent en parallèle, l'information utile est fragmentée :

- **Outlook** concentre des e-mails denses, parfois **multi-sujets** (un même mail parle de plusieurs projets et d'une action transverse) et des fils de réponses qui clôturent ou font évoluer des sujets en cours ;
- **Microsoft Teams** génère des fils de discussion rapides, des captures d'écran et des fichiers échangés à la volée ;
- **OneNote / bloc-notes** recueillent des prises de notes à chaud en réunion ou à l'oral ;
- **Teams Planner** suit les actions à mener, mais reste déconnecté des e-mails reçus et de l'historique des décisions.

Conséquence : pour savoir _« où en est le projet X, qu'a-t-on décidé à telle date, et quelles actions sont attendues de moi aujourd'hui ? »_, il faut fouiller quatre outils différents.

## Ce que Task apporte

1. **Un espace complet par projet** : chaque projet regroupe ses tâches, ses notes structurées et son **historique chronologique unifié** (_« à telle date, via tel mail ou réunion, ce qui a été dit/décidé, les notes prises et les tâches achevées »_).
2. **Gestion naturelle du transverse** :
   - des **tâches et notes autonomes sans projet** pour les sujets ponctuels ou transverses (ex. _« répondre au mail de Yannick »_) ;
   - des **axes / étiquettes transverses** (ex. _« Sécurité »_, _« Infra »_) qui relient un sujet commun à travers plusieurs projets.
3. **Une planification efficace** : vue **Kanban** (triable par priorité, date d'échéance, importance) complétée par une **vue liste globale** de toutes les tâches.
4. **Une prise de notes fluide** : éditeur visuel riche agréable au quotidien, avec **bascule instantanée vers/depuis le Markdown brut**.
5. **Une ingestion universelle assistée par IA (avec validation systématique)** :
   - glisser un e-mail depuis Outlook Windows ou **coller/déposer n'importe quel contenu** (texte, mail, fil Teams, document, PDF, image/capture) ;
   - l'IA analyse, **découpe (split)** si plusieurs sujets sont présents, détecte les **actions attendues de votre part** pour les transformer en tâches, propose le projet cible (existant, nouveau ou transverse) et **rapproche les e-mails de réponse** pour mettre à jour le projet et proposer de **clôturer les tâches associées** ;
   - en cas d'impossibilité ou d'ambiguïté, classement et saisie manuels restent immédiats ;
   - **aucune écriture définitive sans validation utilisateur**.
6. **Un copilote quotidien** :
   - **Bulle IA conversationnelle** pour piloter l'outil en langage naturel (ex. _« j'ai terminé ceci, indique dans le projet que c'est fini et complète la tâche »_, toujours avec aperçu et confirmation) ;
   - **Résumé quotidien IA** présentant chaque jour les tâches du jour et les choses auxquelles penser.
7. **Identité visuelle « Vice Sunset »** : ergonomie façon éditeur de code reprise de Fluxo (neutres clair/sombre, accents néon réservés aux cadres, titres, boutons et repères).

## Principes directeurs

1. **Local d'abord & chiffrement transparent.** Données stockées localement sur Windows dans une base SQLCipher dont la clé est protégée par la session Windows (`safeStorage`). Aucun mot de passe supplémentaire imposé au quotidien, aucune télémétrie.
2. **IA d'entreprise configurable & maîtrisée.** Choix du fournisseur IA via un menu dédié : authentification par token/clé API ou via **`apiKeyHelper`** pour Claude. L'IA propose, l'utilisateur valide toujours.
3. **Sécurité Electron par défaut.** Même socle durci que Fluxo : renderer sandboxé sans Node.js, CSP restrictive, protocole `app://`, preload minimal, validation `zod` côté `main`, assainissement des contenus HTML/PDF/images et politique npm stricte.
4. **Capture sans friction.** Coller n'importe quel format depuis Outlook, Teams ou le presse-papiers et obtenir un tri propre en quelques secondes.
5. **Traçabilité temporelle.** Chaque fait, note ou tâche garde sa date métier d'origine (`occurred_at`) et le lien vers sa source.

## Périmètre v1

- Application Windows Electron + React, thème « Vice Sunset » (clair / sombre / système).
- Base SQLCipher déverrouillée par session Windows + recherche plein texte FTS5.
- Projets, tâches autonomes (transverses sans projet) et axes transverses multi-projets.
- Éditeur de notes visuel avec bascule Markdown et historique combiné par projet.
- Planification Kanban (tri par priorité, échéance, importance) + vue liste globale.
- Ingestion universelle (drag & drop Outlook, collage texte/images/documents/PDF) + analyse IA (split multi-sujets, détection d'actions, rapprochement des mails de réponse, classement manuel de repli) + file de validation.
- Bulle IA d'actions + briefing quotidien IA.

## Non-objectifs

- **Pas de client de messagerie complet** (envoi/réception de boîte mail) : Task ingère les messages utiles pour piloter les projets et tâches.
- **Pas de collaboration multi-utilisateurs temps réel** : Task est un cockpit personnel privé.
- **Pas de support macOS/Linux prioritaire** en v1 (cible Windows assumée, sans fermer la porte à du code portable côté `src/shared` et `src/data`).

## Glossaire

| Terme                   | Définition                                                                                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Source**              | Élément brut ingéré : e-mail Outlook, collage Teams, texte libre, document, PDF ou image. Porte sa date métier d'origine.                                   |
| **Découpage (Split)**   | Scission d'une source multi-sujets en fragments autonomes ciblant chacun un projet ou un sujet transverse.                                                  |
| **Entrée d'historique** | Fait, décision, compte-rendu ou réponse datée rattachée à un projet, mêlée dans la frise aux notes et tâches terminées.                                     |
| **Projet**              | Dossier structurant avec cycle de vie, regroupant historique unifié, notes et tâches.                                                                       |
| **Transverse**          | Soit une **tâche/note autonome sans projet** (ex. « répondre à Yannick »), soit un **axe/étiquette transverse** (ex. « Sécurité ») lié à plusieurs projets. |
| **File de validation**  | SAS de confirmation obligatoire où l'utilisateur valide/corrige ce que l'IA propose (split, projet, nouvelles tâches, tâches à clôturer).                   |
| **Bulle IA**            | Interface conversationnelle intégrée permettant de formuler des actions métier en langage naturel, soumises à confirmation.                                 |
| **Briefing quotidien**  | Synthèse générée chaque jour regroupant les tâches prioritaires du jour, échéances proches et sujets en attente.                                            |
