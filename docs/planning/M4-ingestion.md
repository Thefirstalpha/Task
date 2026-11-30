# M4 — Ingestion universelle & Outlook

> **Statut : ✅ Livré**
> Taille : L · Dépend de : M2, M3

## Objectif

Permettre d'ingérer par **glisser-déposer** ou **copier-coller (`Ctrl+V`)** tout type de contenu professionnel (e-mails Outlook `.msg`/`.eml`, fils Teams HTML/texte, documents `.docx`/`.txt`/`.md`, `.pdf`, images/captures d'écran), en conservant une copie locale sécurisée des fichiers/images et en proposant un classement manuel multi-sujets (split) complet avant l'automatisation IA de M5.

## Périmètre

- Schéma SQLCipher v2 (`schema-v2.ts`) : tables `source_item`, `source_attachment` et colonne `project_event.source_id`.
- Processus isolé d'analyse `src/ingestion/` (`utilityProcess` sans accès DB ni réseau) :
  - Parseur `.eml` (MIME / entêtes / pièces jointes) en TypeScript pur ;
  - Parseur `.msg` Outlook Windows (`@kenjiuno/msgreader`) ;
  - Extracteur `.pdf` (`pdfjs-dist` sans `eval` ni polices système) ;
  - Extracteur `.docx` (ZIP + XML sûr sans XXE) ;
  - Assainisseur HTML Teams / Outlook (conversion sûre vers texte structuré, zéro `innerHTML`).
- Stockage local des copies sous `%APPDATA%/Task/attachments/` adressées par SHA-256 (`ADR-011`) + détection des doublons.
- Zone de dépôt globale dans la fenêtre (`GlobalIngestionLayer`) + collage universel (`Ctrl+V` et lecture presse-papiers Windows via `main` pour captures/HTML/texte).
- Page **Boîte d'ingestion** (`/inbox`) : liste des sources ingérées, aperçu complet (texte, métadonnées, images et pièces jointes ouvrables/exportables), et atelier de **classement & découpage manuel** (1..N fragments → faits d'historique, notes ou tâches projets/transverses).
- Remontée directe vers la source et ses pièces jointes depuis la frise d'historique d'un projet (`C06`).

## Plan d'action

- [x] Ajouter `pdfjs-dist` et `@kenjiuno/msgreader`, créer `schema-v2.ts` et le dépôt `src/data/workspace/sources.ts`. `Socle`
- [x] Implémenter les parseurs isolés (`src/ingestion/`) et le gestionnaire de copies locales (`src/main/ingestion/`). `Besoin`
- [x] Exposer `window.task.ingestion` (dépôt fichier/octets, collage presse-papiers, aperçu image, ouverture/export pièce jointe) avec validation `zod`. `Socle`
- [x] Construire la zone de dépôt globale (`GlobalIngestionLayer`), la page **Boîte d'ingestion** (`/inbox`) et la modale source dans `ProjectDetailPage.tsx`. `Besoin`
- [x] Tests unitaires (parseurs `.eml`, HTML, `.docx`, déduplication, `sources.ts`, `InboxPage`) et test E2E Playwright (ingestion `.eml` + pièce jointe locale, doublon, découpage manuel multi-sujets, remontée vers source). `Socle`
