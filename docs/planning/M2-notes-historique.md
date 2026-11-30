# M2 — Notes (Riche ↔ Markdown) & historique unifié

> **Statut : ✅ Livré et vérifié** (25/11/2026 — Windows 11).
> Taille : L · Dépend de : M1

## Objectif

Offrir une prise de notes de réunion fluide façon OneNote avec **bascule sans perte entre éditeur visuel riche et Markdown brut**, la conversion directe d'actions de note en tâches, et un **historique chronologique unifié par projet** combinant événements datés, notes et tâches terminées.

## Périmètre

- Parseur/sérialiseur bidirectionnel Markdown ↔ blocs structurés (`src/shared/markdown-blocks.ts`) sans HTML brut ni `dangerouslySetInnerHTML`.
- Éditeur **Riche ↔ Markdown** (`RichMarkdownEditor.tsx`) : titres H1–H3, paragraphes (gras, italique, code inline), listes à puces, listes numérotées, cases à cocher interactives, citations, blocs de code, séparateurs, raccourcis Markdown en direct, et bascule instantanée `Riche | Markdown`.
- Notes de réunion (`D01`, `D02`, `D03`) : date de réunion (`meeting_date`), participants, épinglage, rattachement projet ou mode autonome transverse (`project_id: null`), axes transverses, et bouton de conversion `→ Tâche`.
- Événements de projet manuels (`ProjectEvent` : `email`, `teams`, `meeting`, `decision`, `milestone`, `update`) avec date métier `occurred_at`, acteurs et axes transverses.
- Fiche projet (`/projects/:id`) dotée de l'**Historique unifié** (`C03`, `C04`, `C05`, `C06`) : frise chronologique mêlant événements datés, notes et tâches terminées, filtrable par type, axe transverse et texte.

## Plan d'action

### Lot A — Éditeur Riche ↔ Markdown & Notes

- [x] Implémenter `src/shared/markdown-blocks.ts` (parseur/sérialiseur CommonMark/GFM + parseur inline sûr) et ses tests de round-trip. `Besoin`
- [x] Créer `RichMarkdownEditor.tsx` avec barre d'outils, raccourcis de saisie, cases à cocher cliquables, conversion directe en tâche (`D03`) et bascule `Riche | Markdown`. `Besoin`
- [x] Implémenter le dépôt SQLite `notes` (`src/data/workspace/notes.ts`) et la vue **Notes** (`/notes`) : notes par projet ou autonomes transverses, date de réunion, participants, épinglage. `Besoin`

### Lot B — Historique chronologique unifié par projet

- [x] Implémenter le dépôt SQLite `events` et la requête d'historique unifié (`src/data/workspace/events.ts`, `getProjectTimeline`) combinant `ProjectEvent`, `Note` et `Task` terminées (`completed_at`). `Besoin`
- [x] Construire la fiche projet (`/projects/:id`) : onglets `Historique unifié` | `Notes` | `Tâches`, ajout rapide d'un fait daté (`ProjectEventDialog.tsx`), filtres par type/axe/mot-clé, affichage en frise chronologique Vice Sunset. `Besoin`
- [x] Enrichir la vue **Transverse** (`/transverse`) avec la vue croisée par axe (`C05` : projets, événements, notes et tâches liés à un même axe transverse). `Besoin`

### Lot C — Tests

- [x] Tests unitaires Vitest : round-trip Markdown ↔ blocs, parseur inline, CRUD notes, conversion note → tâche, agrégation chronologique unifiée et filtres (`18` fichiers, `41` tests au total). `Socle`
- [x] Tests E2E Playwright : création d'une note de réunion avec bascule Riche ↔ Markdown, conversion d'une ligne en tâche, ajout d'un fait daté dans un projet et vérification de la frise d'historique unifiée après redémarrage (`9/9`). `Socle`

## Critères d'acceptation

- [x] Basculer entre mode Riche et mode Markdown conserve fidèlement la structure et le contenu de la note.
- [x] Une action cochable dans une note peut être convertie en tâche rattachée au bon projet / transverse.
- [x] La fiche d'un projet présente une frise chronologique claire répondant à « qu'a-t-on dit/fait à telle date ? ».
