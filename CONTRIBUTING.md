# Guide de contribution

Merci de ton intérêt pour **Task**. Ce guide résume l'environnement requis, les conventions du dépôt et les vérifications attendues avant toute contribution.

## Prérequis

- **Node.js ≥ 24.12** et **npm ≥ 12.2** (imposés par `.npmrc` et `devEngines` dans `package.json`).
- Politique de chaîne d'approvisionnement (`.npmrc`) : `min-release-age=7`, `strict-allow-scripts=true`, versions exactes (`save-exact=true`).

## Installation et lancement

```bash
git clone https://github.com/Thefirstalpha/Task.git
cd Task
npm install
npm run hooks:install   # active le hook pre-commit (.githooks/pre-commit)
npm run dev             # lancement en mode développement
```

## Vérifications avant commit / PR

```bash
npm run check           # typecheck + lint + format:check + tests unitaires (Vitest)
npm run test:e2e        # build + suite Playwright Electron
```

## Conventions

- **Langue** : français pour l'interface utilisateur et la documentation produit (`docs/`) ; anglais pour le code, les symboles et les identifiants.
- **Commits** : format [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `ci:`, `docs:`, `test:`, `refactor:`, etc.) utilisé par la release automatique.
- **Sécurité** : ne jamais exposer de primitives Node dans le renderer (`contextIsolation`, `sandbox`), valider toute entrée IPC côté `main` avec Zod, et ne jamais utiliser `dangerouslySetInnerHTML` sur du HTML non assaini.
- **Documentation** : tenir `docs/projet/` et `docs/architecture/` à jour lorsque l'architecture, le modèle de données ou les fonctionnalités évoluent (voir `GEMINI.md` / `CLAUDE.md`).
