export const fr = {
  app: {
    name: 'Task',
    localData: 'Données locales Windows',
    encryptedSession: 'Base SQLCipher · Session Windows',
    ready: 'M1 à M6 opérationnels',
  },
  ai: {
    transmitted:
      'Lors d’une analyse, Task transmet au fournisseur configuré : le texte de la source (et des pièces jointes lisibles), les noms, codes et alias des projets actifs, les titres des tâches ouvertes et les noms des axes transverses. Les images ne sont pas envoyées. Rien n’est appliqué sans votre validation.',
    status: {
      ready: 'IA prête',
      pending: 'IA à configurer',
      off: 'IA désactivée',
    },
    errors: {
      disabled: 'L’analyse IA est désactivée dans les Paramètres.',
      'not-configured': 'Configuration IA incomplète (URL, token ou commande apiKeyHelper).',
      'helper-failed':
        'La commande apiKeyHelper a échoué, expiré ou n’a renvoyé aucune clé (aucun détail n’est journalisé).',
      unauthorized: 'Le fournisseur a refusé l’authentification (clé invalide ou expirée).',
      overloaded:
        'Le modèle est temporairement surchargé (HTTP 503 / 429). Réessaie dans quelques instants ou change de modèle.',
      'provider-error': 'Le fournisseur IA a renvoyé une erreur.',
      network: 'Fournisseur IA injoignable (réseau, URL ou délai dépassé).',
      'bad-response': 'Réponse du fournisseur IA illisible.',
      'invalid-output':
        'L’IA n’a pas produit de proposition exploitable : classe la source manuellement.',
      'vault-unavailable': 'Base locale chiffrée indisponible.',
      'not-found': 'Source introuvable.',
      'empty-source': 'La source est vide : rien à analyser.',
    },
  },
  nav: {
    main: 'Navigation principale',
    cockpit: 'Cockpit',
    inbox: 'Boîte d’ingestion',
    planning: 'Planification',
    projects: 'Projets',
    transverse: 'Transverse',
    notes: 'Notes',
    settings: 'Paramètres',
  },
  titleBar: {
    search: 'Rechercher un projet, une note, une tâche…',
    searchSoon: 'Recherche globale et palette de commandes (Ctrl+K)',
    theme: (label: string) => `Thème : ${label} (cliquer pour changer)`,
  },
  theme: {
    system: 'Système',
    light: 'Clair',
    dark: 'Sombre',
  },
  projects: {
    title: 'Projets',
    subtitle: 'Dossiers suivis, alias pour la future IA, tâches dédiées et historique unifié.',
    newProject: 'Nouveau projet',
    editProject: 'Modifier le projet',
    empty: 'Aucun projet dans ce filtre. Crée ton premier projet pour démarrer son historique.',
    searchPlaceholder: 'Filtrer par nom, code, alias…',
    statuses: {
      active: 'Actif',
      paused: 'En pause',
      done: 'Terminé',
      archived: 'Archivé',
    },
    filters: {
      all: 'Tous (hors archivés)',
      active: 'Actifs',
      paused: 'En pause',
      done: 'Terminés',
      archived: 'Archivés',
    },
    fields: {
      name: 'Nom du projet',
      code: 'Code court (optionnel)',
      aliases: 'Alias / mots-clés IA (séparés par des virgules)',
      description: 'Contexte / description',
      status: 'Statut',
      color: 'Couleur',
      topics: 'Axes transverses',
    },
    tabs: {
      timeline: 'Historique unifié',
      notes: 'Notes',
      tasks: 'Tâches',
      docs: 'Documentation',
    },
    timeline: {
      addEvent: 'Consigner un fait',
      empty: 'Aucune entrée pour l’instant dans cet historique.',
      filterAll: 'Tout',
      filterEvent: 'Événements',
      filterNote: 'Notes',
      filterTask: 'Tâches finies',
      eventTypes: {
        meeting: 'Réunion orale',
        teams: 'Teams',
        email: 'E-mail',
        decision: 'Décision',
        milestone: 'Jalon',
        update: 'Mise à jour',
      },
      fields: {
        type: 'Source / nature',
        date: 'Date métier',
        title: 'Titre / fait marquant',
        actors: 'Interlocuteurs (séparés par des virgules)',
        sourceRef: 'Référence source (optionnelle)',
        content: 'Ce qui a été dit ou décidé',
      },
    },
  },
  transverse: {
    title: 'Transverse',
    subtitle:
      'Tâches et notes autonomes sans projet (ex. « Répondre à Yannick ») et axes transverses multi-projets.',
    standaloneTasks: 'Tâches autonomes (hors projet)',
    standalonePlaceholder: 'Ex. Répondre au mail de Yannick…',
    standaloneEmpty: 'Aucune tâche autonome en cours.',
    standaloneNotes: 'Notes autonomes (hors projet)',
    standaloneNotesEmpty: 'Aucune note autonome.',
    axesTitle: 'Axes transverses multi-projets',
    newAxis: 'Nouvel axe',
    axisNamePlaceholder: 'Ex. Sécurité, Infra, RH…',
    axesEmpty: 'Aucun axe transverse créé.',
    crossViewEmpty: 'Aucun élément rattaché à cet axe pour l’instant.',
  },
  notes: {
    title: 'Notes & réunions',
    subtitle: 'Éditeur visuel fluide avec bascule instantanée Riche ↔ Markdown.',
    newNote: 'Nouvelle note',
    emptyList: 'Aucune note correspondante.',
    emptySelection: 'Sélectionne une note à gauche ou crée une nouvelle note de réunion.',
    fields: {
      title: 'Titre de la note',
      project: 'Projet (ou transverse autonome)',
      noProject: 'Aucun projet — note transverse autonome',
      meetingDate: 'Date de réunion',
      participants: 'Participants (séparés par des virgules)',
      topics: 'Axes transverses',
    },
    editor: {
      richMode: 'Riche',
      markdownMode: 'Markdown',
      convertToTask: 'Créer tâche',
      convertedFeedback: 'Tâche ajoutée depuis la note.',
    },
  },
  tasks: {
    add: 'Ajouter une tâche',
    titlePlaceholder: 'Intitulé de l’action à faire…',
    priorities: {
      low: 'Basse',
      medium: 'Normale',
      high: 'Haute',
      urgent: 'Urgente',
    },
    statuses: {
      todo: 'À faire',
      in_progress: 'En cours',
      waiting: 'En attente',
      done: 'Terminée',
    },
    importance: {
      1: 'Normale',
      2: 'Importante',
      3: 'Critique',
    },
  },
  planning: {
    title: 'Planification',
    subtitle: 'Tableau Kanban et liste globale : tâches de projets et actions transverses.',
    newTask: 'Nouvelle tâche',
    empty: 'Aucune tâche dans cette vue.',
    views: {
      kanban: 'Kanban',
      list: 'Liste globale',
    },
    sortBy: {
      priority: 'Priorité',
      dueDate: 'Échéance',
      importance: 'Importance',
      project: 'Projet',
    },
  },
  inbox: {
    title: 'Boîte d’ingestion',
    subtitle:
      'Déposer un e-mail Outlook (.msg/.eml), un document (PDF, Word), une image ou coller un extrait Teams.',
    pickFiles: 'Importer des fichiers',
    pasteClipboard: 'Coller le presse-papiers',
    manualPaste: 'Coller un texte brut',
    emptyQueue: 'Aucune source dans ce filtre. Dépose un fichier n’importe où ou colle un extrait.',
    kinds: {
      email: 'E-mail',
      teams: 'Teams',
      meeting: 'Réunion',
      document: 'Document',
      image: 'Image',
      clipboard: 'Presse-papiers',
    },
    statuses: {
      pending: 'À classer',
      processed: 'Classés',
      archived: 'Archivés',
    },
  },
  cockpit: {
    title: 'Cockpit du jour',
    subtitle: 'Vue synthétique de tes projets actifs, actions prioritaires et sources à classer.',
    activeProjects: 'Projets actifs',
    openTasks: 'Tâches ouvertes',
    standaloneTasks: 'Tâches transverses',
    pendingInbox: 'Sources à classer',
    notesCount: 'Notes enregistrées',
    priorityTasks: 'Actions prioritaires',
    roadmapNote:
      'Active et configure un fournisseur IA dans les Paramètres pour générer ton briefing quotidien et utiliser la bulle d’actions.',
  },
  settings: {
    title: 'Paramètres',
    subtitle:
      'Apparence « Vice Sunset », chiffrement Windows, sauvegardes et informations système.',
    appearance: {
      title: 'Apparence',
      description:
        'Fonds neutres façon éditeur de code, accents coucher de soleil réservés aux repères utiles.',
    },
    privacy: {
      title: 'Confidentialité & écran',
      contentProtection: 'Exclure la fenêtre des captures et partages d’écran',
      contentProtectionHint:
        'Protège vos e-mails et notes professionnelles lors d’un partage d’écran Teams.',
    },
    vault: {
      title: 'Base chiffrée & sauvegardes',
      description:
        'Stockage SQLCipher local dont la clé 256 bits est protégée par ta session Windows (DPAPI).',
      statusReady: 'Chiffrement actif (SQLCipher + DPAPI Windows)',
      statusError: 'Service de données indisponible',
      backupDb: 'Sauvegarder la base (.sqlite)',
      exportJson: 'Exporter en JSON',
      exportMarkdown: 'Exporter en Markdown',
      actionOk: (path: string) => `Enregistré : ${path}`,
      actionCancelled: 'Opération annulée.',
      actionError: 'Échec de l’opération.',
    },
    ai: {
      title: 'Moteur IA',
      description:
        'Anthropic (Claude) ou Google (Gemini). Authentification par token chiffré (DPAPI) ou par commande PowerShell locale.',
    },
    about: {
      title: 'À propos de Task',
      description: 'Application personnelle locale, isolée et sans télémétrie.',
      version: 'Version',
      runtime: 'Environnement',
    },
  },
  sections: {
    inbox: {
      title: 'Boîte d’ingestion IA',
      subtitle:
        'Déposer un e-mail Outlook ou coller un fil Teams, un document, un PDF ou une image pour tri et découpage.',
      milestone: 'M4 / M5',
      highlights: [
        'Glisser-déposer Outlook Windows et collage universel Ctrl+V (M4)',
        'Découpage multi-sujets (split) et proposition de projet ou nouveau projet (M5)',
        'Détection des actions attendues et clôture de tâches via mails de réponse après validation (M5)',
      ],
    },
    planning: {
      title: 'Planification',
      subtitle: 'Piloter toutes vos actions (projets et tâches transverses) en Kanban ou en liste.',
      milestone: 'M3',
      highlights: [
        'Tableau Kanban par statuts, triable par priorité, échéance et importance',
        'Vue liste globale regroupant tâches de projets et tâches autonomes sans projet',
        'Traçabilité directe vers la note ou l’e-mail d’origine',
      ],
    },
    milestoneBadge: (milestone: string) => `Jalon ${milestone}`,
    plannedTitle: 'Capacités prévues pour cette section',
    openSettings: 'Ouvrir les paramètres',
  },
  errors: {
    'not-found': 'Élément introuvable.',
    'duplicate-name': 'Un élément portant déjà ce nom existe.',
    'invalid-reference': 'Projet ou axe transverse référencé introuvable.',
    'vault-unavailable': 'Base locale chiffrée indisponible.',
    generic: 'Une erreur est survenue lors de l’opération.',
  },
  error: {
    title: 'Un problème est survenu dans l’interface',
    description:
      'Vos données ne sont pas affectées. L’erreur a été consignée dans le journal local de Task (rien n’est envoyé en ligne).',
    retry: 'Réessayer',
    reload: 'Recharger l’interface',
    details: 'Détail technique',
  },
}

export type Dictionary = typeof fr
