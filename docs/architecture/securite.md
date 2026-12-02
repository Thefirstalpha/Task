# Sécurité

**Task** manipule des données professionnelles potentiellement confidentielles : e-mails Outlook internes, fils Teams, comptes-rendus de réunions orales, documents et captures d'écran, ainsi que des secrets d'authentification IA (tokens ou `apiKeyHelper`). La sécurité est intégrée dès le socle initial.

## Actifs à protéger

| Actif                      | Exemples                                                         | Risque principal                                |
| -------------------------- | ---------------------------------------------------------------- | ----------------------------------------------- |
| Données professionnelles   | E-mails, notes de réunion, captures Teams, noms de projets       | Lecture directe sur disque en cas d'accès tiers |
| Secrets d'authentification | Clé de base SQLCipher, token IA, jeton fourni par `apiKeyHelper` | Fuite d'accès ou facturation / usurpation       |
| Intégrité de l'exécution   | Renderer React recevant du contenu issu d'e-mails ou de Teams    | XSS / exécution de code depuis un contenu piégé |

## Mesures d'architecture (reprises de Fluxo et adaptées à Task)

1. **Isolation stricte du renderer** : `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, `webviewTag: false`, `app.enableSandbox()`.
2. **Protocole privé `app://task/` & CSP stricte** : jamais de `file://` ; en production `default-src 'none'`, scripts `'self'` uniquement, aucune requête réseau directe depuis le renderer (`connect-src 'self'`).
3. **IPC validé** : vérification de l'émetteur, validation stricte par schéma `zod`, API `window.task` minimale et figée dans le preload, erreurs réduites à des codes propres côté renderer.
4. **Assainissement des contenus externes** :
   - Aucune utilisation d'`innerHTML`, `outerHTML` ou `dangerouslySetInnerHTML`.
   - Le HTML issu d'Outlook ou de Teams est converti/nettoyé côté main/worker (suppression scripts, styles dangereux, pixels de suivi externes) avant toute persistence ou affichage.
   - Les PDF et images sont analysés dans le processus isolé avec limites de taille.
5. **Liens externes** : aucune navigation de la fenêtre hors des origines de l'application (`will-navigate` / `will-redirect` bloqués) ni nouvelle fenêtre (`setWindowOpenHandler` → `deny`, liste blanche `EXTERNAL_LINK_HOSTS`). Un lien de contenu Markdown (`[libellé](url)`, `<url>`, URL nue) n'est ouvert dans le navigateur système que sur **clic explicite** de l'utilisateur, via `app.openExternal`, et seulement s'il est **HTTPS sans identifiants intégrés** (`isOpenableLinkUrl`, vérifié côté renderer et côté `main`) ; l'URL complète est affichée au survol. Les autres schémas (`http:`, `file:`, `javascript:`…) restent du texte non cliquable ([ADR-016](decisions.md)).

## Chiffrement lié à la session Windows (M1)

- La base locale utilise **SQLite3 Multiple Ciphers (format SQLCipher 4)** dans le `utilityProcess` de données.
- Une clé aléatoire de 256 bits est générée au premier lancement, puis **chiffrée par le système Windows (DPAPI)** via `electron.safeStorage`.
- À l'ouverture de la session Windows de l'utilisateur, Task déchiffre la clé automatiquement via `safeStorage` et déverrouille la base sans ressaisie manuelle de mot de passe ; en dehors de la session Windows de l'utilisateur, le fichier `.sqlite` reste illisible.
- Sauvegardes chiffrées avec la même politique.

## Sécurité de l'authentification IA (`token` et `apiKeyHelper`)

Task prend en charge deux modes d'authentification pour l'IA d'entreprise configurée ([ADR-008](decisions.md#adr-008--fournisseur-ia-configurable-token-ou-apikeyhelper-et-validation-humaine-obligatoire)) :

1. **Token / clé API saisie** :
   - Chiffré immédiatement côté `main` via `safeStorage` avant sauvegarde dans les préférences locales.
   - Jamais renvoyé en clair vers le renderer après enregistrement (seul un état `configured: true` et un éventuel suffixe masqué sont affichés).
2. **`apiKeyHelper` Claude (commande PowerShell)** :
   - Deux sources possibles, toujours confirmées explicitement dans les Paramètres ([ADR-012](decisions.md#adr-012--authentification-apikeyhelper-via-settingsjson-claude-ou-saisie-personnalisée)) : lecture/import du champ `"apiKeyHelper"` de `%USERPROFILE%\.claude\settings.json` (avec affichage de la commande détectée avant validation) ou saisie d'une commande PowerShell personnalisée.
   - Exécuté **exclusivement dans le process `main`** via PowerShell (`-NoProfile -NonInteractive`), jamais depuis le renderer ni avec des arguments issus d'un contenu externe.
   - Exécution bornée (timeout court, ex. 10 s), sans journalisation de la sortie brute, jeton conservé uniquement en mémoire le temps de l'appel ou jusqu'à expiration courte.
   - En cas d'échec ou d'expiration, erreur claire remontée à l'utilisateur sans exposer le jeton ni les variables d'environnement dans les logs.

## Copies locales des pièces jointes

- Les fichiers, PDF, `.msg`/`.eml` et images conservés localement ([ADR-011](decisions.md#adr-011--conservation-locale-dune-copie-des-fichiers-pdf-et-images-déposés)) sont écrits uniquement par le process `main` dans `%APPDATA%/Task/attachments/` sous un nom dérivé de leur empreinte SHA-256 (aucun chemin utilisateur brut ni traversée de répertoire), et ne sont jamais exécutés automatiquement.

## Journaux & chaîne d'approvisionnement

- **Journaux locaux expurgés** : rotation automatique ; jamais de contenu d'e-mail, de texte de note, de token ou de sortie `apiKeyHelper` dans les fichiers de log.
- **Chaîne d'approvisionnement npm** : fichier [`.npmrc`](../../.npmrc) strict (`npm >= 12`, `strict-allow-scripts=true`, `min-release-age=7`, `allow-git=none`, `allow-remote=none`, `save-exact=true`).

## Rappels de tâches et détection de partage Teams (lot 2)

- **Notifications côté processus principal** : `Notification` Electron est créée dans `main` (`src/main/reminders/wiring.ts`), donc hors de `setPermissionRequestHandler` (le renderer n'obtient aucune permission de notification web). Le clic ne transmet au renderer que l'identifiant de la tâche, validé par un motif UUID avant toute navigation.
- **Script PowerShell fixe** (`src/main/reminders/sharing-detector.ts`) : le script est une constante du code, sans entrée externe, lancé par `execFile` avec un délai de 8 s et une sortie plafonnée. Il ne lit que les titres des fenêtres visibles des processus Teams ; rien n'est journalisé ni conservé.
- **Aucun appel cloud sans réglage** : les rappels ne partent que si « Rappels de tâches » est activé **et** l'IA configurée. Sinon, le choix est fait localement, sans réseau.
- **Données envoyées à l'IA** : titre, projet, priorité, échéance (date et heure), « en attente de », kind. Jamais les descriptions, notes, e-mails ni le contenu des sources.
