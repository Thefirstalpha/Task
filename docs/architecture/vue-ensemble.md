# Architecture — vue d'ensemble

## Stack cible

Stack alignée sur Fluxo, adaptée à Windows et aux besoins d'ingestion universelle et d'IA de **Task**.

| Domaine                    | Choix retenu                                                            | Notes                                                                             |
| -------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Application de bureau      | Electron (cible principale Windows)                                     | Isolation stricte (`sandbox`, `contextIsolation`, CSP)                            |
| Build                      | `electron-vite` (Vite + TypeScript strict)                              | Points d'entrée `main`, `preload`, `renderer`, `data-service`, `ingestion-parser` |
| Interface                  | React 19 + TypeScript strict + Tailwind CSS 4                           | Design tokens « Vice Sunset » (`--tk-*`)                                          |
| État & données front       | Zustand + TanStack Query                                                | Requêtes typées via IPC, invalidation réactive                                    |
| Validation                 | `zod`                                                                   | Contrats IPC et schémas de sorties structurées IA                                 |
| Base de données            | SQLite chiffré (SQLCipher via `better-sqlite3-multiple-ciphers`) + FTS5 | Déverrouillée automatiquement via `safeStorage` (session Windows)                 |
| Icônes                     | `lucide-react`                                                          | Cohérence visuelle avec Fluxo                                                     |
| Tests & qualité            | Vitest, Testing Library, Playwright (E2E), ESLint, Prettier             | Vérifications automatisées dès M0                                                 |
| Chaîne d'approvisionnement | `npm >= 12`, `.npmrc` strict (`allowScripts`, `min-release-age=7`)      | Repris intégralement de Fluxo                                                     |

Les bibliothèques spécifiques d'ingestion (`.msg`, `.eml`, PDF, OCR/images) et d'édition riche/Markdown seront ajoutées au jalon qui en a besoin (**M2** pour l'éditeur, **M4** pour les parseurs, **M5** pour les adaptateurs IA), jamais par anticipation.

## Processus et frontières de confiance

Les e-mails Outlook, fils Teams, PDF et images collés peuvent contenir du HTML ou des structures externes non fiables : la séparation stricte des processus est donc indispensable.

```mermaid
flowchart LR
  subgraph R["Renderer — sandboxé (sans Node, CSP stricte)"]
    UI["React · Kanban/Liste · Éditeur Riche/MD · Bulle IA · Boîte d'ingestion"]
  end
  subgraph P["Preload — pont minimal"]
    API["window.task (API typée via contextBridge)"]
  end
  subgraph M["Process main — privilégié"]
    IPC["Handlers IPC : vérification émetteur + schémas zod"]
    SEC["Protocole app:// · CSP · durcissement navigation · safeStorage"]
    ING["Orchestration ingestion (drop, presse-papiers universel, fichiers)"]
    AI["Service IA (token chiffré ou apiKeyHelper local)"]
  end
  subgraph D["utilityProcess — service de données & parseurs"]
    DB[("Base SQLCipher + FTS5")]
    PARSE["Parseurs isolés (.msg, .eml, PDF, docs, HTML → texte sûr)"]
  end
  UI --> API --> IPC
  IPC --> ING
  IPC --> DB
  ING --> PARSE
  ING --> AI
```

1. **Renderer** : aucun accès à Node.js, aucun accès réseau direct, aucun accès disque direct. Tout HTML issu d'un e-mail ou d'un collage Teams est assaini ou converti en texte/Markdown sûr côté main/worker avant affichage.
2. **Preload** : expose `window.task`, une fonction métier par besoin, jamais d'accès générique à `ipcRenderer`.
3. **Process main** : détient `safeStorage` (clé SQLCipher liée à la session Windows, clés d'API IA), exécute le cas échéant l'`apiKeyHelper` configuré avec garde-fous stricts (voir [Sécurité](securite.md)), et orchestre les appels réseau vers le fournisseur IA choisi.
4. **Service de données (`utilityProcess`)** : seul à ouvrir la base SQLCipher, garantissant la réactivité de l'interface et la testabilité pure sous Node.js.
5. **Code partagé (`src/shared`)** : TypeScript pur (modèles, schémas `zod`, contrats IPC, utilitaires de dates), sans dépendance Electron/React/Node.

## Arborescence cible (M0 → M6)

```text
Task/
├─ docs/                 Documentation vivante (projet, design, architecture, planning)
├─ src/
│  ├─ main/              Process main : fenêtre, protocole app://, sécurité, IPC, presse-papiers, IA/apiKeyHelper
│  ├─ data/              Service de données (utilityProcess) : SQLCipher, migrations, FTS5, sauvegardes
│  ├─ ingestion/         Parseurs isolés (.msg, .eml, PDF, docs, images)
│  ├─ preload/           Pont contextBridge typé (window.task)
│  ├─ renderer/          Interface React (coque Vice Sunset, Cockpit, Kanban/Liste, Projets, Notes, Bulle IA)
│  └─ shared/            Types métier, schémas zod, contrats IPC
├─ tests/e2e/            Tests Playwright sur la build de production
├─ scripts/              Outils build / tests / vérification poids
└─ build/                Icône et configuration packaging Windows (NSIS / portable)
```
