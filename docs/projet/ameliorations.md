# Pistes d'amélioration

Liste vivante des améliorations identifiées, classées par priorité. Chaque piste indique son état : ⬜ à faire · 🟡 en cours · ✅ fait · 💭 à décider.

## 1. Validation et dette ouverte

| État | Piste                                                                              | Notes                                                                                                 |
| ---- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 🟡   | Valider sur la vraie appli les fonctions qui n'ont été testées qu'unitairement     | Voir la [checklist de validation](checklist-validation.md).                                           |
| ✅   | Corriger les 2 tests e2e en échec (M1+M2, M3)                                      | Suite complète validée : 16/16 tests Playwright passent (`npm run test:e2e`).                         |
| ✅   | Confirmer le build Windows sur GitHub Actions                                      | Confirmé sur le workflow `Auto Release` (build `.exe`, `.blockmap`, `latest.yml` en succès).          |
| ⬜   | Le 5 décembre 2026 : passer `cross-spawn` à 7.1.0 et `tar` à 8.0.2 via `overrides` | Failles restantes de `npm audit` (1 critique, 1 élevée). Bloqué par la politique `min-release-age=7`. |

## 2. Sécurité et qualité (CI)

| État | Piste                                                                                                           | Notes                                                                                                                                                                          |
| ---- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 🟡   | Scan `npm audit` en CI, bloquant sur « high »                                                                   | Bloquant sur `--omit=dev` dans `.github/workflows/ci.yml` ; audit complet en mode informatif en attendant le correctif `cross-spawn` / `tar` du 5 décembre 2026.               |
| ✅   | SonarCloud                                                                                                      | `sonar-project.properties` et job CI dans `.github/workflows/ci.yml` avec remontée `coverage/lcov.info` ; workflow CI validé au vert sur GitHub Actions.                       |
| ✅   | Trivy (scan du dépôt : vulnérabilités du lockfile, secrets, configuration des workflows ; scan de l'installeur) | Scan dépôt (`vuln,misconfig,secret`) configuré via `trivy.yaml` et `.github/workflows/ci.yml` ; scan de l'installeur (`release/`) ajouté dans `.github/workflows/release.yml`. |
| ✅   | Gitleaks (détection de secrets commités)                                                                        | Intégré dans `.github/workflows/ci.yml` via `gitleaks/gitleaks-action@v2`.                                                                                                     |
| 💭   | Licence du dépôt                                                                                                | Aucune licence aujourd'hui. Décision à prendre avant de rendre le dépôt public.                                                                                                |

## 3. Plateformes

| État | Piste                              | Notes                                                                                                                                                                       |
| ---- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 💭   | Builds macOS et Linux, non signés  | Décidé. Bloquants : trousseau/libsecret pour `safeStorage` sous Linux ; fonctions PowerShell à désactiver hors Windows ; auto-mise à jour à désactiver sur macOS non signé. |
| ⬜   | Une seule release avec tous les OS | Un job par OS qui ajoute ses fichiers à la même release. Le workflow actuel ne publie que le `.exe`.                                                                        |

## 4. Produit

| État | Piste                                                                     | Notes                                                                                                                           |
| ---- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 💭   | Rappels en arrière-plan via une icône dans la zone de notification        | Fermer la fenêtre ne quitterait plus l'appli, pour que les rappels continuent. Change le comportement de fermeture : à valider. |
| ✅   | Avertissement dans les réglages quand la détection Teams est « inconnue » | Alerte affichée dans `SettingsPage` via `window.task.reminders.getTeamsSharingStatus()` quand les rappels sont actifs.          |
| ✅   | Prompt dédié au reformatage des faits consignés                           | `REFORMAT_FACT_SYSTEM_PROMPT` dans `src/main/ai/notes.ts`, utilisé depuis `ProjectEventDialog` (`kind: 'fact'`).                |
| ✅   | Réduire les images de plus de 5 Mo avant envoi à l'IA                     | Compression JPEG et redimensionnement progressif via `fitImageDataUrlForAi` (`src/main/ai/image-resize.ts`).                    |
| 💭   | Restaurer une version de la documentation depuis l'historique             | Aujourd'hui l'historique est en lecture seule.                                                                                  |
| ✅   | Purge du journal de consommation IA (effacer ou garder N mois)            | Méthode workspace `aiUsagePurge` et contrôle de purge dans `AiUsageDialog`.                                                     |

## 5. Documentation et dépôt

| État | Piste                                        | Notes                                                                 |
| ---- | -------------------------------------------- | --------------------------------------------------------------------- |
| ⬜   | Captures d'écran dans le README              | Une fois la validation manuelle (`checklist-validation.md`) terminée. |
| ✅   | CHANGELOG consolidé et guide de contribution | `CHANGELOG.md` et `CONTRIBUTING.md` ajoutés à la racine.              |
