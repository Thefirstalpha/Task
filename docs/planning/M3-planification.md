# M3 — Planification Kanban & liste globale

> **Statut : ✅ Livré**
> Taille : L · Dépend de : M1

## Objectif

Offrir une vue de planification inspirée de Microsoft Teams / Planner réunissant toutes les tâches (liées à un projet comme autonomes transverses) en **tableau Kanban** et en **vue liste globale**, avec tri multi-critères, sous-tâches cochables et remontée vers l'origine.

## Périmètre

- Sous-tâches / checklist (`task_checklist_item`) : ajout, coche, suppression et progression sur les cartes.
- Vue **Kanban** (`/planning`) : 4 colonnes (`À faire`, `En cours`, `En attente`, `Terminée`), glisser-déposer et changement rapide de statut, tri configurable (**priorité**, **échéance**, **importance**, **projet**).
- **Vue liste globale** : tableau compact triable regroupant toutes les tâches, édition rapide de statut/priorité/échéance.
- Filtres : projet / transverses autonomes, urgence (`Aujourd'hui & en retard`, `Cette semaine`, `En attente`), axe transverse, recherche.
- Modale complète d'édition de tâche (`TaskDialog.tsx`) et enrichissement du **Cockpit** avec les tâches prioritaires du jour.

## Plan d'action

- [x] Ajouter la gestion des sous-tâches (`taskChecklistAdd`, `taskChecklistToggle`, `taskChecklistDelete`) et le déplacement/positionnement de cartes dans `src/data/workspace/tasks.ts`. `Besoin`
- [x] Construire `TaskDialog.tsx` (édition complète, projet ou transverse autonome, priorité, importance, échéance, « en attente de », checklist, lien d'origine). `Besoin`
- [x] Construire `PlanningPage.tsx` (bascule `Kanban | Liste globale`, filtres et tris priorité/date/importance, drag & drop + actions clavier). `Besoin`
- [x] Enrichir `CockpitPage.tsx` avec le bloc « Actions prioritaires ». `Besoin`
- [x] Tests unitaires (checklist, `PlanningPage`) et test E2E Playwright (Kanban, sous-tâches, passage en liste globale, persistance). `Socle`
