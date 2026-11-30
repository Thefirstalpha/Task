import type {
  EventType,
  ProjectStatus,
  TaskColumnStatus,
  TaskPriority,
} from '@shared/workspace/model'
import { logger } from '../logger'
import type { VaultManager } from '../vault/vault-manager'

function isoOffsetDays(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}

interface SeedTopicDef {
  name: string
  description: string
  color: string
}

interface SeedProjectDef {
  name: string
  code: string
  aliases: string[]
  description: string
  status: ProjectStatus
  color: string
  topicIndexes: number[]
}

const TOPICS: SeedTopicDef[] = [
  {
    name: 'Sécurité',
    description: 'Durcissement, IAM, audits et vulnérabilités',
    color: '#FF3D8B',
  },
  {
    name: 'Cloud & Infra',
    description: 'Kubernetes, réseau, observabilité et CI/CD',
    color: '#2DE2E6',
  },
  { name: 'Conformité RGPD', description: 'Registre, rétention, DPO et privacy', color: '#B24BF3' },
  { name: 'Performance', description: 'Latence, budgets, cache et profiling', color: '#FF7A3D' },
  {
    name: 'Expérience utilisateur',
    description: 'Design system, accessibilité et ergonomie',
    color: '#FFD166',
  },
]

const PROJECTS: SeedProjectDef[] = [
  {
    name: 'Migration IAM & SSO Entreprise',
    code: 'IAM-26',
    aliases: ['SSO', 'OIDC', 'Okta', 'Entra ID'],
    description:
      'Unification de l’authentification OIDC/SAML sur l’ensemble des portails internes.',
    status: 'active',
    color: '#FF3D8B',
    topicIndexes: [0, 2],
  },
  {
    name: 'Refonte Réseau & NetBox',
    code: 'NET-01',
    aliases: ['NetBox', 'IPAM', 'VLAN', 'BGP'],
    description:
      'Cartographie complète des équipements réseau, automatisation Ansible et suivi IPAM.',
    status: 'active',
    color: '#2DE2E6',
    topicIndexes: [1, 0],
  },
  {
    name: 'Plateforme Observabilité OpenTelemetry',
    code: 'OBS-14',
    aliases: ['OTel', 'Grafana', 'Tempo', 'Prometheus'],
    description: 'Centralisation des traces, métriques et journaux applicatifs avec alertes SLO.',
    status: 'active',
    color: '#FF7A3D',
    topicIndexes: [1, 3],
  },
  {
    name: 'Portail Client v3',
    code: 'WEB-30',
    aliases: ['Portail', 'React', 'Design System'],
    description:
      'Nouvelle interface client responsive, thème clair/sombre et accessibilité WCAG AA.',
    status: 'active',
    color: '#FFD166',
    topicIndexes: [4, 3],
  },
  {
    name: 'Conformité NIS2 & Audit Annuel',
    code: 'NIS2-26',
    aliases: ['NIS2', 'SOC2', 'Pentest', 'RSSI'],
    description: 'Mise en conformité directive NIS2, exercices de crise et remédiation pentest.',
    status: 'active',
    color: '#B24BF3',
    topicIndexes: [0, 2],
  },
  {
    name: 'Data Lake & Pipeline Analytics',
    code: 'DATA-08',
    aliases: ['dbt', 'Snowflake', 'Airflow', 'ETL'],
    description:
      'Fiabilisation des pipelines nocturnes, gouvernance des schémas et coûts requêtes.',
    status: 'active',
    color: '#2DE2E6',
    topicIndexes: [1, 2, 3],
  },
  {
    name: 'Modernisation Poste Windows',
    code: 'WIN-11',
    aliases: ['Intune', 'Autopilot', 'BitLocker'],
    description: 'Déploiement Autopilot, chiffrement BitLocker et gestion des certificats postes.',
    status: 'active',
    color: '#FF7A3D',
    topicIndexes: [0, 4],
  },
  {
    name: 'API Partenaires & Gateway',
    code: 'API-02',
    aliases: ['Kong', 'Rate Limit', 'OpenAPI'],
    description: 'Exposition sécurisée des API B2B avec quotas, mTLS et portail développeur.',
    status: 'active',
    color: '#FF3D8B',
    topicIndexes: [0, 1, 3],
  },
  {
    name: 'Plan de Reprise d’Activité (PRA)',
    code: 'PRA-99',
    aliases: ['Backup', 'DRP', 'RTO', 'RPO'],
    description:
      'Tests de bascule multi-région, vérification des sauvegardes immuables et runbooks.',
    status: 'paused',
    color: '#B24BF3',
    topicIndexes: [0, 1],
  },
  {
    name: 'Outillage Interne & Automatisations',
    code: 'OPS-05',
    aliases: ['Scripts', 'Slack Bot', 'Ticketing'],
    description: 'Automatisation des tâches récurrentes d’exploitation et intégrations internes.',
    status: 'active',
    color: '#FFD166',
    topicIndexes: [3, 4],
  },
]

const PARTICIPANTS_POOL = [
  ['Yannick', 'Claire', 'Thomas'],
  ['Sophie', 'Marc', 'Lucas', 'Camille'],
  ['Yannick', 'Nadia', 'Antoine'],
  ['Julie', 'Romain', 'Élodie'],
]

const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'urgent']
const EVENT_TYPES: EventType[] = ['email', 'teams', 'meeting', 'decision']

/**
 * Peuple la base locale avec un jeu de données conséquent (10 projets, axes transverses,
 * nombreuses notes de réunion/personnelles, tâches terminées/en cours et événements).
 */
export async function seedDemoWorkspace(vault: VaultManager): Promise<void> {
  const existingProjectsRes = await vault.workspace('projectsList', { includeArchived: true })
  const existingCodes = new Set(
    existingProjectsRes.ok ? existingProjectsRes.value.map((p) => p.code) : [],
  )

  const existingTopicsRes = await vault.workspace('topicsList', { includeArchived: true })
  const topicByName = new Map<string, string>(
    existingTopicsRes.ok ? existingTopicsRes.value.map((t) => [t.name, t.id]) : [],
  )

  const topicIds: string[] = []
  for (const t of TOPICS) {
    const existing = topicByName.get(t.name)
    if (existing) {
      topicIds.push(existing)
      continue
    }
    const res = await vault.workspace('topicCreate', t)
    if (res.ok) topicIds.push(res.value.id)
  }

  let createdProjects = 0
  let createdNotes = 0
  let createdTasks = 0
  let createdEvents = 0

  for (let pIdx = 0; pIdx < PROJECTS.length; pIdx++) {
    const def = PROJECTS[pIdx]!
    if (existingCodes.has(def.code)) continue

    const projTopicIds = def.topicIndexes
      .map((idx) => topicIds[idx])
      .filter((id): id is string => Boolean(id))
    const projRes = await vault.workspace('projectCreate', {
      name: def.name,
      code: def.code,
      aliases: def.aliases,
      description: def.description,
      status: def.status,
      color: def.color,
      topicIds: projTopicIds,
    })
    if (!projRes.ok) continue
    const projectId = projRes.value.id
    createdProjects++

    // 3 notes de réunion par projet (= 30 notes de réunion)
    for (let m = 1; m <= 3; m++) {
      const participants = PARTICIPANTS_POOL[(pIdx + m) % PARTICIPANTS_POOL.length]!
      const meetingDate = isoOffsetDays(-(m * 6 + pIdx))
      const noteRes = await vault.workspace('noteCreate', {
        projectId,
        title: `Comité ${def.code} #${m} — Point d’avancement et arbitrages`,
        meetingDate,
        participants,
        pinned: m === 1 && pIdx < 3,
        topicIds: projTopicIds.slice(0, 1),
        bodyMarkdown: [
          `## Contexte (${meetingDate})`,
          `Revue hebdomadaire sur **${def.name}** avec ${participants.join(', ')}.`,
          '',
          '## Décisions actées',
          `- Validation du jalon intermédiaire #${m} sur le périmètre ${def.aliases[0] ?? def.code}.`,
          '- Gel des changements non critiques avant la fenêtre de mise en production.',
          '',
          '## Points d’attention',
          '- Vérifier la compatibilité des prérequis côté sécurité et journalisation.',
          '- Planifier un point de synchronisation sous 5 jours.',
        ].join('\n'),
      })
      if (noteRes.ok) createdNotes++
    }

    // 6 tâches par projet : 2 terminées, 2 à faire, 1 en cours, 1 en attente (= 60 tâches projet)
    const taskSpecs: Array<{
      title: string
      status: TaskColumnStatus
      priority: TaskPriority
      importance: 1 | 2 | 3
      dueOffset: number
      waitingOn?: string
      checklist?: string[]
    }> = [
      {
        title: `[${def.code}] Cadrage initial et validation d’architecture`,
        status: 'done',
        priority: 'high',
        importance: 3,
        dueOffset: -14,
      },
      {
        title: `[${def.code}] Revue sécurité et contrôle des accès`,
        status: 'done',
        priority: 'medium',
        importance: 2,
        dueOffset: -5,
      },
      {
        title: `[${def.code}] Rédiger le dossier d’exploitation et runbook`,
        status: 'in_progress',
        priority: PRIORITIES[(pIdx + 1) % PRIORITIES.length]!,
        importance: 3,
        dueOffset: pIdx % 3 === 0 ? 0 : 2,
        checklist: [
          'Documenter la procédure de rollback',
          'Ajouter les seuils d’alerte',
          'Faire relire par l’équipe exploit',
        ],
      },
      {
        title: `[${def.code}] Finaliser les tests de non-régression`,
        status: 'todo',
        priority: PRIORITIES[(pIdx + 2) % PRIORITIES.length]!,
        importance: 2,
        dueOffset: pIdx === 0 ? -1 : 4 + (pIdx % 5),
        checklist: ['Jeu de test nominal', 'Cas limites et reprise sur erreur'],
      },
      {
        title: `[${def.code}] Préparer la communication aux équipes utilisatrices`,
        status: 'todo',
        priority: 'low',
        importance: 1,
        dueOffset: 10 + pIdx,
      },
      {
        title: `[${def.code}] Retour validation fournisseur / RSSI`,
        status: 'waiting',
        priority: 'high',
        importance: 2,
        dueOffset: 3,
        waitingOn: pIdx % 2 === 0 ? 'Équipe Sécurité' : 'Yannick',
      },
    ]

    for (const spec of taskSpecs) {
      const taskRes = await vault.workspace('taskCreate', {
        projectId,
        title: spec.title,
        description: `Tâche rattachée au projet ${def.name} (${def.code}).`,
        columnStatus: spec.status,
        priority: spec.priority,
        importance: spec.importance,
        dueDate: isoOffsetDays(spec.dueOffset),
        waitingOn: spec.waitingOn ?? '',
        topicIds: projTopicIds.slice(0, 1),
      })
      if (taskRes.ok) {
        createdTasks++
        if (spec.checklist) {
          for (let i = 0; i < spec.checklist.length; i++) {
            const itemRes = await vault.workspace('taskChecklistAdd', {
              taskId: taskRes.value.id,
              label: spec.checklist[i]!,
            })
            if (itemRes.ok && i === 0 && spec.status === 'in_progress') {
              await vault.workspace('taskChecklistToggle', {
                id: itemRes.value.id,
                done: true,
              })
            }
          }
        }
      }
    }

    // 3 événements d'historique par projet (= 30 événements)
    for (let e = 0; e < 3; e++) {
      const evType = EVENT_TYPES[(pIdx + e) % EVENT_TYPES.length]!
      const evRes = await vault.workspace('projectEventCreate', {
        projectId,
        eventType: evType,
        occurredAt: isoOffsetDays(-(e * 4 + 1)),
        title:
          evType === 'email'
            ? `Échange mail : validation prérequis ${def.code}`
            : evType === 'teams'
              ? `Fil Teams : synchronisation technique ${def.aliases[0] ?? def.code}`
              : evType === 'decision'
                ? `Décision : choix d’architecture validé pour ${def.code}`
                : `Atelier de conception ${def.code}`,
        content: `Synthèse consignée automatiquement pour le suivi du projet ${def.name}.`,
        actors: PARTICIPANTS_POOL[(pIdx + e) % PARTICIPANTS_POOL.length]!,
        topicIds: projTopicIds.slice(0, 1),
      })
      if (evRes.ok) createdEvents++
    }
  }

  // 12 notes personnelles (hors projet)
  const personalNotes = [
    {
      title: 'Checklist démarrage de semaine',
      body: '- Revoir les échéances critiques dans le Cockpit\n- Trier la boîte de réception\n- Mettre à jour les projets en attente',
      pinned: true,
      topicIdx: 4,
    },
    {
      title: 'Commandes PowerShell utiles (certificats & réseau)',
      body: '```powershell\nGet-ChildItem Cert:\\CurrentUser\\My\nTest-NetConnection -Port 443\n```',
      pinned: true,
      topicIdx: 0,
    },
    {
      title: 'Idées d’amélioration pour les rituels d’équipe',
      body: 'Limiter les réunions à 30 minutes avec ordre du jour écrit 24h avant.',
      pinned: false,
      topicIdx: 4,
    },
    {
      title: 'Suivi budget licences SaaS Q4',
      body: 'Vérifier les renouvellements automatiques avant le 15 du mois.',
      pinned: false,
      topicIdx: 1,
    },
    {
      title: 'Mémo rétention des journaux & RGPD',
      body: 'Purge à 90 jours pour les journaux applicatifs, anonymisation des exports.',
      pinned: false,
      topicIdx: 2,
    },
    {
      title: 'Points à aborder en 1:1 avec Yannick',
      body: '1. Priorisation IAM vs Observabilité\n2. Charge de support sur le trimestre',
      pinned: false,
      topicIdx: 0,
    },
    {
      title: 'Veille technique Electron & SQLCipher',
      body: 'Tester la montée de version mineure sur une branche dédiée avant déploiement.',
      pinned: false,
      topicIdx: 3,
    },
    {
      title: 'Procédure d’accueil nouvel arrivant',
      body: 'Création compte SSO, accès dépôts Git, briefing sécurité J+1.',
      pinned: false,
      topicIdx: 0,
    },
    {
      title: 'Notes conférence Architecture Cloud',
      body: 'Retours d’expérience sur la réduction de la latence p99 et le coût des traces.',
      pinned: false,
      topicIdx: 3,
    },
    {
      title: 'Liste de lectures techniques',
      body: '- Designing Data-Intensive Applications\n- Release It!',
      pinned: false,
      topicIdx: 1,
    },
  ]

  const existingNotesRes = await vault.workspace('notesList', { projectId: null })
  const existingNoteTitles = new Set(
    existingNotesRes.ok ? existingNotesRes.value.map((n) => n.title) : [],
  )
  for (const pn of personalNotes) {
    if (existingNoteTitles.has(pn.title)) continue
    const tId = topicIds[pn.topicIdx]
    const res = await vault.workspace('noteCreate', {
      projectId: null,
      title: pn.title,
      bodyMarkdown: pn.body,
      pinned: pn.pinned,
      topicIds: tId ? [tId] : [],
    })
    if (res.ok) createdNotes++
  }

  // 10 tâches transverses autonomes (sans projet : 4 terminées, 6 ouvertes)
  const standaloneTasks: Array<{
    title: string
    status: TaskColumnStatus
    priority: TaskPriority
    dueOffset: number
    topicIdx: number
  }> = [
    {
      title: 'Répondre au mail de Yannick sur le planning Q1',
      status: 'todo',
      priority: 'urgent',
      dueOffset: 0,
      topicIdx: 0,
    },
    {
      title: 'Valider la note de frais déplacement',
      status: 'todo',
      priority: 'medium',
      dueOffset: 2,
      topicIdx: 4,
    },
    {
      title: 'Renouveler les accès VPN de l’équipe',
      status: 'in_progress',
      priority: 'high',
      dueOffset: 1,
      topicIdx: 0,
    },
    {
      title: 'Préparer les slides de rétrospective mensuelle',
      status: 'todo',
      priority: 'medium',
      dueOffset: 5,
      topicIdx: 4,
    },
    {
      title: 'Relancer le DPO sur la validation du registre',
      status: 'waiting',
      priority: 'high',
      dueOffset: 3,
      topicIdx: 2,
    },
    {
      title: 'Archiver les anciens comptes-rendus T3',
      status: 'todo',
      priority: 'low',
      dueOffset: 12,
      topicIdx: 2,
    },
    {
      title: 'Mettre à jour les mots de passe de test locaux',
      status: 'done',
      priority: 'medium',
      dueOffset: -3,
      topicIdx: 0,
    },
    {
      title: 'Nettoyer les branches Git obsolètes',
      status: 'done',
      priority: 'low',
      dueOffset: -7,
      topicIdx: 1,
    },
    {
      title: 'Envoyer le récapitulatif hebdomadaire',
      status: 'done',
      priority: 'medium',
      dueOffset: -2,
      topicIdx: 4,
    },
    {
      title: 'Tester la sauvegarde chiffrée du coffre',
      status: 'done',
      priority: 'high',
      dueOffset: -4,
      topicIdx: 0,
    },
  ]

  const existingStandaloneRes = await vault.workspace('tasksList', {
    projectId: null,
    includeDone: true,
  })
  const existingStandaloneTitles = new Set(
    existingStandaloneRes.ok ? existingStandaloneRes.value.map((t) => t.title) : [],
  )
  for (const st of standaloneTasks) {
    if (existingStandaloneTitles.has(st.title)) continue
    const tId = topicIds[st.topicIdx]
    const res = await vault.workspace('taskCreate', {
      projectId: null,
      title: st.title,
      columnStatus: st.status,
      priority: st.priority,
      importance: st.priority === 'urgent' || st.priority === 'high' ? 3 : 2,
      dueDate: isoOffsetDays(st.dueOffset),
      topicIds: tId ? [tId] : [],
    })
    if (res.ok) createdTasks++
  }

  logger.info(
    `[seed-demo] Données insérées : ${createdProjects} projets, ${createdNotes} notes, ${createdTasks} tâches, ${createdEvents} événements.`,
  )
}
