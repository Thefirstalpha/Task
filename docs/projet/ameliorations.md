# Pistes d'amélioration

Liste vivante des améliorations identifiées, classées par priorité. Chaque piste indique son état : ⬜ à faire · 🟡 en cours · ✅ fait · 💭 à décider.

## 1. Validation et dette ouverte

| État | Piste                                                                              | Notes                                                                                                 |
| ---- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 🟡   | Valider sur la vraie appli les fonctions qui n'ont été testées qu'unitairement     | Voir la [checklist de validation](checklist-validation.md).                                           |
| 🟡   | Corriger les 2 tests e2e en échec (M1+M2, M3)                                      | Sélecteurs ambigus, pas des bugs produit. À faire avant toute release.                                |
| ⬜   | Confirmer le build Windows sur GitHub Actions                                      | Le build local est bloqué par le proxy réseau (certificat auto-signé).                                |
| ⬜   | Le 5 décembre 2026 : passer `cross-spawn` à 7.1.0 et `tar` à 8.0.2 via `overrides` | Failles restantes de `npm audit` (1 critique, 1 élevée). Bloqué par la politique `min-release-age=7`. |

## 2. Sécurité et qualité (CI)

| État | Piste                                                                                                           | Notes                                                                                                                                                                                 |
| ---- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ⬜   | Scan `npm audit` en CI, bloquant sur « high »                                                                   | À activer une fois les deux failles ci-dessus corrigées.                                                                                                                              |
| 🟡   | SonarCloud                                                                                                      | Déjà branché côté SonarCloud (projet `Thefirstalpha_Task`), analyse automatique. Vérifier la Quality Gate et les hotspots sur le tableau de bord. Pas de configuration dans le dépôt. |
| ⬜   | Trivy (scan du dépôt : vulnérabilités du lockfile, secrets, configuration des workflows ; scan de l'installeur) | Sur le modèle du workflow de Seedflix. Attend le fichier de Seedflix.                                                                                                                 |
| ⬜   | Gitleaks (détection de secrets commités)                                                                        | Gratuit, sans compte.                                                                                                                                                                 |
| 💭   | Licence du dépôt                                                                                                | Aucune licence aujourd'hui. Décision à prendre avant de rendre le dépôt public.                                                                                                       |

## 3. Plateformes

| État | Piste                              | Notes                                                                                                                                                                       |
| ---- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 💭   | Builds macOS et Linux, non signés  | Décidé. Bloquants : trousseau/libsecret pour `safeStorage` sous Linux ; fonctions PowerShell à désactiver hors Windows ; auto-mise à jour à désactiver sur macOS non signé. |
| ⬜   | Une seule release avec tous les OS | Un job par OS qui ajoute ses fichiers à la même release. Le workflow actuel ne publie que le `.exe`.                                                                        |

## 4. Produit

| État | Piste                                                                     | Notes                                                                                                                           |
| ---- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 💭   | Rappels en arrière-plan via une icône dans la zone de notification        | Fermer la fenêtre ne quitterait plus l'appli, pour que les rappels continuent. Change le comportement de fermeture : à valider. |
| ⬜   | Avertissement dans les réglages quand la détection Teams est « inconnue » | Prévu dans le plan des rappels, pas encore fait.                                                                                |
| ⬜   | Prompt dédié au reformatage des faits consignés                           | Aujourd'hui le reformatage des faits réutilise le prompt des notes.                                                             |
| ⬜   | Réduire les images de plus de 5 Mo avant envoi à l'IA                     | Aujourd'hui elles sont ignorées.                                                                                                |
| 💭   | Restaurer une version de la documentation depuis l'historique             | Aujourd'hui l'historique est en lecture seule.                                                                                  |
| ⬜   | Purge du journal de consommation IA (effacer ou garder N mois)            |                                                                                                                                 |

## 5. Documentation et dépôt

| État | Piste                                        | Notes                                                    |
| ---- | -------------------------------------------- | -------------------------------------------------------- |
| ⬜   | Captures d'écran dans le README              | Une fois la validation et les tests e2e faits.           |
| ⬜   | CHANGELOG consolidé et guide de contribution | Les notes de release existent, pas de fichier consolidé. |
