# Instructions pour les agents IA (Gemini ou autre)

Ce fichier s'adresse à toute IA qui intervient sur ce dépôt. Il complète, sans les répéter, les documents de référence : [docs/README.md](docs/README.md) (index), [docs/planning/README.md](docs/planning/README.md) (feuille de route), [docs/planning/questions-ouvertes.md](docs/planning/questions-ouvertes.md) et [docs/architecture/decisions.md](docs/architecture/decisions.md). Lis-les avant toute tâche non triviale.

## Règle n°1 — garder la documentation synchronisée avec le code

La documentation de `docs/` est la référence vivante du projet, pas un rapport après coup. Après **chaque** lot de travail qui modifie l'application ou son cadrage :

1. **Mets à jour le jalon concerné** (`docs/planning/M*.md`) — une tâche ne se coche que pour du code écrit, testé et documenté.
2. **Mets à jour le statut** dans [docs/projet/fonctionnalites.md](docs/projet/fonctionnalites.md) (✅ fait · 🟡 partiel · ⬜ à faire · 💭 à l'étude).
3. **Répercute tout changement d'entités ou de règles** dans [docs/architecture/modele-de-donnees.md](docs/architecture/modele-de-donnees.md).
4. **Consigne toute décision structurante** dans [docs/architecture/decisions.md](docs/architecture/decisions.md) sous un nouvel ADR ; une décision existante ne se réécrit pas silencieusement, une nouvelle ADR la remplace.
5. **Retire les questions tranchées** de [docs/planning/questions-ouvertes.md](docs/planning/questions-ouvertes.md) en renvoyant vers l'ADR correspondante.

## Ne pas anticiper au-delà de ce qui est demandé

- Ne lance pas un jalon ou un lot fonctionnel non demandé, même s'il semble logique.
- Si une tâche touche une question encore ouverte (`docs/planning/questions-ouvertes.md`), signale-le et demande validation plutôt que de trancher silencieusement dans le code.
- N'ajoute pas de dépendance ni d'abstraction « au cas où » : chaque ajout doit répondre à un besoin validé.

## Principes techniques et d'intégration

Cette application manipule des données professionnelles potentiellement confidentielles (e-mails, notes de réunion, messages Teams) :

- **Sécurité Electron par défaut.** Renderer isolé (`sandbox`, `contextIsolation`, pas de `nodeIntegration`, CSP stricte, protocole privé `app://`). Toute exposition au renderer passe par un preload typé minimal et des entrées validées côté `main`.
- **Aucune fuite involontaire vers l'extérieur.** Les données restent locales ; aucun appel vers une IA cloud ne doit se produire sans configuration explicite ni information claire sur ce qui est transmis.
- **Traçabilité et validation humaine pour l'IA.** Toute classification, création de projet ou découpage multi-sujets produit par l'IA reste explicable (lien vers la source brute/extrait d'origine) et corrigeable facilement.
- **Cohérence visuelle « Vice Sunset ».** Réutiliser strictement les tokens, contrastes WCAG AA, neutres et dégradés documentés dans [docs/design/systeme-de-design.md](docs/design/systeme-de-design.md) (inspirés de Fluxo).
- **Langues.** Le français est la langue de la documentation produit et de l'interface cible ; le code, les symboles et les identifiants restent en anglais.
- **Tests et qualité.** Pas d'`innerHTML` ni de `dangerouslySetInnerHTML` sur du contenu issu d'e-mails ou de notes HTML non assainis. Vérifier types, lint, formatage et tests avant de considérer un lot terminé.
