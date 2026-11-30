# Feuille de route

Feuille de route validée suite aux décisions `ADR-005` à `ADR-010`. Chaque jalon s'appuie sur le précédent et livre une application fonctionnelle et testée.

## Vue d'ensemble

| Jalon                        | Titre                                | Objectif                                                                                                 | Statut   | Taille |
| ---------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------- | -------- | ------ |
| [M0](M0-fondations.md)       | Fondations                           | Socle Electron + React sécurisé, thème « Vice Sunset », i18n FR, qualité, tests                          | ✅ Livré | M      |
| [M1](M1-base-projets.md)     | Base chiffrée, projets & transverses | SQLCipher (`safeStorage` Windows), CRUD projets, axes transverses, tâches autonomes                      | ✅ Livré | M      |
| [M2](M2-notes-historique.md) | Notes (Riche ↔ MD) & historique      | Éditeur visuel ↔ Markdown, historique unifié par projet (événements, notes, tâches finies)               | ✅ Livré | L      |
| [M3](M3-planification.md)    | Planification Kanban & liste         | Tableau Kanban (tri priorité, date, importance) + vue liste globale                                      | ✅ Livré | L      |
| [M4](M4-ingestion.md)        | Ingestion universelle & Outlook      | Drop Outlook / collage universel (texte, HTML, PDF, docs, images) + classement manuel                    | ✅ Livré | L      |
| [M5](M5-ia.md)               | Moteur IA, `apiKeyHelper` & split    | Config IA (`token` / `apiKeyHelper`), split multi-sujets, actions attendues, clôture mail, file de revue | ✅ Livré | XL     |
| [M6](M6-assistant-fts.md)    | Bulle IA, briefing quotidien & FTS   | Bulle d'actions IA validables, résumé quotidien du jour, recherche FTS5, `Ctrl+K`, package Windows       | ✅ Livré | L      |

## Dépendances

```mermaid
flowchart LR
  M0[M0 Fondations] --> M1[M1 Base SQLCipher & Projets]
  M1 --> M2[M2 Notes & Historique unifié]
  M1 --> M3[M3 Kanban & Liste globale]
  M2 --> M4[M4 Ingestion universelle]
  M3 --> M4
  M4 --> M5[M5 IA : apiKeyHelper, split & validation]
  M2 --> M6[M6 Bulle IA, Briefing & FTS5]
  M3 --> M6
  M5 --> M6
```

## Pourquoi cet ordre ?

1. **Socle sûr dès M0** : isolation Electron, thème « Vice Sunset », polices embarquées et chaîne de tests/lint empêchent toute dette structurelle.
2. **Base chiffrée et modèle complet en M1** : `Project`, `TransverseTopic`, `Task` (avec `project_id` optionnel) et chiffrement Windows `safeStorage` posés avant les vues riches.
3. **Utilisable au quotidien dès M2–M3** : prise de notes fluide, historique unifié par projet et planification Kanban/liste fonctionnent même sans IA.
4. **Ingestion robuste avant IA (M4 → M5)** : extraction fiable de tous les formats (Outlook, collage Teams, PDF, images) et fallback manuel en M4, puis couche IA configurable (`token` / `apiKeyHelper`), découpage multi-sujets et rapprochement de réponses en M5.
5. **Copilote quotidien en M6** : bulle d'actions IA, briefing quotidien, recherche plein texte FTS5 et packaging Windows.
