# Système de design — « Vice Sunset » (hérité de Fluxo)

## Intention

Reprendre fidèlement l'identité visuelle de Fluxo : une interface **légère et neutre**, dans l'esprit des éditeurs de code modernes (fonds gris profonds en sombre, blancs cassés en clair), où la couleur est **réservée** aux cadres, titres, boutons, états actifs, pastilles de projets et statuts. Ces accents évoquent les couchers de soleil néon de la côte de Floride — rose, orange, violet, lagon — sans jamais envahir la zone de lecture des notes, e-mails ou tâches.

Le préfixe des variables CSS de Task est `--tk-*`.

## Couleurs

### Neutres

| Rôle                               | Token                               | Clair                | Sombre               |
| ---------------------------------- | ----------------------------------- | -------------------- | -------------------- |
| Fond d'application, barre de titre | `--tk-bg`, `--tk-titlebar`          | `#f8f8f8`            | `#181818`            |
| Surface (cartes, panneaux)         | `--tk-surface`                      | `#ffffff`            | `#1f1f1f`            |
| Surfaces secondaires               | `--tk-surface-2`, `--tk-surface-3`  | `#f3f3f3`, `#ebebeb` | `#262626`, `#2e2e2e` |
| Bordures                           | `--tk-border`, `--tk-border-strong` | `#e5e5e5`, `#d4d4d4` | `#2b2b2b`, `#3c3c3c` |
| Texte principal                    | `--tk-text`                         | `#1f1f1f` (16,5:1)   | `#e6e6e6` (13,2:1)   |
| Texte secondaire                   | `--tk-text-2`                       | `#4d4d4d` (8,5:1)    | `#b4b4b4` (8,0:1)    |
| Texte atténué                      | `--tk-text-muted`                   | `#6b6b6b` (5,3:1)    | `#8f8f8f` (5,1:1)    |
| Ombre                              | `--tk-shadow`                       | `rgb(0 0 0 / 0.06)`  | `rgb(0 0 0 / 0.45)`  |

### Accents « Vice Sunset »

Tous ≥ 4,5:1 sur `--tk-surface` (WCAG AA, texte normal).

| Nom        | Token         | Clair             | Sombre             | Usage type dans Task                                        |
| ---------- | ------------- | ----------------- | ------------------ | ----------------------------------------------------------- |
| Rose néon  | `--tk-pink`   | `#c8175f` (5,6:1) | `#ff5fa2` (5,8:1)  | Accent principal, élément actif de navigation, badges clés  |
| Couchant   | `--tk-orange` | `#b93c06` (5,7:1) | `#ff8a3d` (7,0:1)  | Accent secondaire, échéances proches / priorités hautes     |
| Crépuscule | `--tk-violet` | `#6d28d9` (7,1:1) | `#b392ff` (6,7:1)  | Accent tertiaire, suggestions IA, split et bulle IA         |
| Lagon      | `--tk-teal`   | `#0b7a72` (5,2:1) | `#2dd4c4` (8,9:1)  | Liens, focus clavier, axes transverses et filtres actifs    |
| Or         | `--tk-gold`   | `#8a5a00` (5,9:1) | `#ffc24d` (10,3:1) | Éléments épinglés, points d'attention du briefing quotidien |

### Dégradés signature

| Token                  | Clair                         | Sombre                        | Usage                                                        |
| ---------------------- | ----------------------------- | ----------------------------- | ------------------------------------------------------------ |
| `--tk-gradient-sunset` | `#d9480f → #d0156a → #7c3aed` | `#ffb347 → #ff3d8b → #a970ff` | Titres d'affiche, liserés de cartes en tête, barre active    |
| `--tk-gradient-action` | `#c8175f → #c2410c`           | `#ff5fa2 → #ff8a3d`           | Boutons principaux, bulle IA, barre d'état                   |
| `--tk-on-action`       | `#ffffff` (≥ 5,2:1)           | `#1a0b14` (≥ 6,7:1)           | Texte posé sur `--tk-gradient-action`                        |
| `--tk-glow`            | `rgb(200 23 95 / 0.16)`       | `rgb(255 95 162 / 0.2)`       | Halo de survol des boutons principaux et de la zone de dépôt |

### Statuts & palette des projets / axes transverses

- **Statuts opérationnels fixes** (jamais thématisés, toujours doublés d'une icône et d'un libellé) :
  - Bon / terminé : `#0ca30c`
  - Attention / en attente : `#fab219`
  - Important / priorité haute : `#ec835a`
  - Critique / en retard ou bloqué : `#d03b3b`
- **Palette catégorielle (8 teintes validées daltonisme)** reprise pour distinguer les projets et axes transverses :
  1. Rose néon (`#dd2a80` / `#e8428c`)
  2. Couchant (`#e5690c` / `#e26b1b`)
  3. Lagon (`#0e9b8f` / `#10a89b`)
  4. Or (`#dca81c` / `#bb8d0d`)
  5. Violet (`#7a40da` / `#8c5ee8`)
  6. Corail (`#cc272e` / `#d33a3c`)
  7. Océan (`#0977cb` / `#2f8adc`)
  8. Palmier (`#278733` / `#409d48`)

## Typographie

| Rôle                       | Police                       | Règles                                                                      |
| -------------------------- | ---------------------------- | --------------------------------------------------------------------------- |
| Titres d'affiche, logotype | **Bebas Neue** (SIL OFL)     | Capitales, interlettrage `0.04em`, dégradé `--tk-gradient-sunset`.          |
| Interface, notes, tâches   | **Inter Variable** (SIL OFL) | `14px` de base ; titres de carte `13px` semi-gras ; corps de notes lisible. |
| Dates, compteurs, tableaux | Inter, `tabular-nums`        | Alignement net dans les timelines, listes de tâches et tableaux.            |

Polices embarquées localement en WOFF2 (`latin` + `latin-ext`, aucune requête réseau), comme dans Fluxo.

## Mise en page & composants clés de Task

- **Coque façon éditeur de code** :
  - Barre de titre intégrée **40 px** (`nativeTheme.themeSource` pour éviter tout flash blanc/noir au démarrage, couleurs natives synchronisées avec `--tk-bg`).
  - Barre latérale gauche (~**224 px**) : Cockpit / Briefing du jour, Boîte d'ingestion IA (compteur en attente), Planification (Kanban / Liste), Projets, Transverses, Notes, Paramètres. Barre verticale dégradée sur la page active.
  - Barre d'état **24 px** sur `--tk-gradient-action` (état du fournisseur IA configuré, nombre de tâches du jour, raccourcis).
- **Briefing quotidien IA** : carte vedette en tête du Cockpit (`.tk-card--accent` avec liseré dégradé `2px`), synthétisant « Tâches du jour » et « À penser ».
- **Vues Planification (Planner)** :
  - **Kanban** : colonnes sur `--tk-surface-2`, cartes de tâches sur `--tk-surface`, tri configurable (priorité, date d'échéance, importance, projet).
  - **Liste globale** : tableau compact avec colonnes triables et édition rapide du statut, de l'échéance et de la priorité.
- **Éditeur de notes** : éditeur visuel épuré sur `--tk-surface` avec interrupteur segmenté `Riche | Markdown` permettant de basculer à tout moment sans perte de mise en forme.
- **Historique unifié par projet** : frise verticale (`--tk-border-strong`) affichant dans l'ordre chronologique les événements datés (Outlook, Teams, réunion orale), notes de réunion et tâches terminées, filtrables par type.
- **Zone de dépôt / collage universel** : surbrillance discrète (`.tk-frame` + `--tk-glow`) lors du glisser-déposer ; bouton d'ingestion ou `Ctrl+V` depuis n'importe où.
- **Bulle IA flottante / panneau latéral** : bouton discret en bas à droite (dégradé `--tk-gradient-action`) ouvrant un tiroir compact de chat d'actions avec cartes d'aperçu validables (`Confirmer` / `Modifier` / `Annuler`).

## Accessibilité

- Contrastes WCAG AA vérifiés (clair et sombre).
- Focus clavier visible (contour `--tk-teal` de `2px`).
- La couleur ne porte jamais le sens à elle seule (toujours doublée d'une icône et d'un libellé pour le type de source, la priorité ou le statut).
- Respect de `prefers-reduced-motion: reduce`.
