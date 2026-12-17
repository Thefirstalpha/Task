export const fr = {
  app: {
    name: 'Task',
    localData: 'Données locales Windows',
    encryptedSession: 'Base SQLCipher · Session Windows',
  },
  ai: {
    transmitted: (imagesEnabled: boolean) =>
      `Lors d’une analyse, Task transmet au fournisseur configuré : le texte de la source (et des pièces jointes lisibles), les noms, codes et alias des projets actifs, les titres des tâches ouvertes, les noms des axes transverses et votre contexte de travail (page « Mon contexte ») s’il est renseigné. ${
        imagesEnabled
          ? 'Les images jointes sont aussi envoyées (4 au plus), car « Analyse des images par l’IA » est activé dans les réglages.'
          : 'Les images ne sont pas envoyées (« Analyse des images par l’IA » est désactivé dans les réglages).'
      } Rien n’est appliqué sans votre validation.`,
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
      'images-disabled':
        'La source ne contient que des images, et leur analyse par l’IA est désactivée. Active « Analyse des images par l’IA » dans les réglages.',
      'images-unavailable':
        'La source ne contient que des images, et aucune ne peut être transmise (trop volumineuse ou illisible).',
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
    workContext: 'Mon contexte',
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
    subtitle: 'Dossiers suivis, alias de classement IA, tâches dédiées et historique unifié.',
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
  extract: {
    docTypes: {
      email: 'E-mail',
      meeting_minutes: 'Compte-rendu de réunion',
      backlog: 'Backlog',
      specification: 'Spécification',
      report: 'Rapport',
      planning: 'Planning',
      discussion: 'Discussion',
      other: 'Autre document',
    },
    itemKinds: {
      feature: 'Fonctionnalités',
      requirement: 'Exigences',
      decision: 'Décisions',
      action: 'Actions',
      milestone: 'Jalons',
      risk: 'Risques',
      question: 'Questions ouvertes',
      fact: 'Faits',
    },
    entityKinds: {
      person: 'Personne',
      organization: 'Organisation',
      system: 'Système',
      other: 'Autre',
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
    aiSetupHint:
      'Active et configure un fournisseur IA dans les Paramètres pour générer ton briefing quotidien et utiliser la bulle d’actions.',
  },
  settings: {
    title: 'Paramètres',
    appearance: {
      title: 'Apparence',
      description: 'Thème clair, sombre ou aligné sur Windows.',
    },
    privacy: {
      title: 'Confidentialité & écran',
      contentProtection: 'Exclure la fenêtre des captures et partages d’écran',
      aiImageAnalysisTitle: 'Analyse des images par l’IA',
      aiImageAnalysis:
        'Envoyer les images jointes à l’IA pour en extraire le texte et les tableaux',
      aiImageAnalysisHint:
        'Désactivé par défaut. Quand c’est activé, les captures et images d’une source analysée sont transmises au fournisseur IA configuré : elles quittent la machine. Les images ne sont envoyées qu’au moment où tu lances une analyse.',
      taskRemindersTitle: 'Rappels de tâches',
      taskReminders: 'Rappels horaires sur les tâches à finir vite',
      taskRemindersHint:
        'Une fois par heure (application ouverte), l’IA choisit au plus 3 tâches à rappeler à partir de leur titre, projet, priorité et échéance (et de ton contexte de travail s’il est renseigné) — jamais les descriptions ni les notes. Aucun rappel pendant un partage d’écran Teams. Sans information sur le partage, seules les tâches urgentes à échéance proche sont affichées.',
      taskRemindersTeamsUnknownWarning:
        'La détection du partage d’écran Teams est indisponible (état inconnu). Les rappels restent limités aux tâches urgentes à échéance proche, mais pourraient s’afficher pendant un partage.',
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
