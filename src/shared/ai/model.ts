import type { PropertyType, PropertyValue, PropertyVisibility } from '../properties'
import type { ReminderRepeat } from '../scheduled-reminders'
import type { EventType, TaskColumnStatus, TaskPriority } from '../workspace/model'

export const AI_PROVIDERS = ['anthropic', 'google'] as const
export type AiProvider = (typeof AI_PROVIDERS)[number]

export const AI_AUTH_MODES = ['token', 'helper'] as const
export type AiAuthMode = (typeof AI_AUTH_MODES)[number]

export const AI_HELPER_SOURCES = ['claude-settings', 'custom'] as const
export type AiHelperSource = (typeof AI_HELPER_SOURCES)[number]

export const DEFAULT_AI_BASE_URL = 'https://api.anthropic.com'
export const DEFAULT_AI_MODEL = 'claude-sonnet-4-5'

export const AI_PROVIDER_DEFAULTS: Record<AiProvider, { baseUrl: string; model: string }> = {
  anthropic: { baseUrl: DEFAULT_AI_BASE_URL, model: DEFAULT_AI_MODEL },
  google: { baseUrl: 'https://generativelanguage.googleapis.com', model: 'gemini-2.5-flash' },
}

/** Limites de ce qui est transmis au fournisseur (affichées à l'utilisateur). */
export const AI_LIMITS = {
  maxSourceChars: 30_000,
  maxProjects: 80,
  maxOpenTasks: 100,
  maxSplits: 10,
  maxTasksPerSplit: 10,
} as const

/** Vue publique de la configuration : ne contient jamais le token. */
export interface AiConfigView {
  enabled: boolean
  provider: AiProvider
  baseUrl: string
  model: string
  authMode: AiAuthMode
  tokenConfigured: boolean
  helperCommand: string
  helperSource: AiHelperSource
  /** Activée, URL valide et identifiants renseignés : l'analyse peut être lancée. */
  ready: boolean
  secureStorageAvailable: boolean
}

export interface AiConfigPatch {
  enabled?: boolean
  provider?: AiProvider
  baseUrl?: string
  model?: string
  authMode?: AiAuthMode
  /** Chaîne vide : efface le token enregistré. */
  token?: string
  helperCommand?: string
  helperSource?: AiHelperSource
}

export type AiUpdateOutcome =
  | { ok: true; config: AiConfigView }
  | { ok: false; reason: 'invalid-url' | 'secure-storage-unavailable' }

export interface DetectedClaudeHelper {
  found: boolean
  command: string
  baseUrl: string
}

export type AiFailureReason =
  | 'disabled'
  | 'not-configured'
  | 'helper-failed'
  | 'unauthorized'
  | 'overloaded'
  | 'provider-error'
  | 'network'
  | 'bad-response'
  | 'invalid-output'
  | 'vault-unavailable'
  | 'not-found'
  | 'empty-source'
  | 'images-disabled'
  | 'images-unavailable'

export type AiTestOutcome = { ok: true } | { ok: false; reason: AiFailureReason; detail?: string }

export type AiAnalyzeOutcome =
  { ok: true; splitCount: number } | { ok: false; reason: AiFailureReason; detail?: string }

/** Structuration IA d'une source (fiche d'extraction enrichie, ADR-026). */
export type AiExtractOutcome =
  { ok: true; itemCount: number } | { ok: false; reason: AiFailureReason; detail?: string }

export type AiSplitTarget =
  | { kind: 'project'; projectId: string }
  | { kind: 'new_project'; name: string; description: string; aliases: string[] }
  | { kind: 'transverse' }

export interface AiProposalTask {
  title: string
  description: string
  priority: TaskPriority
  dueDate: string | null
  /** Absent des propositions enregistrées avant l'ajout de l'heure. */
  dueTime?: string | null
}

/** Un sujet identifié par l'IA, déjà rapproché des projets, axes et tâches réels. */
export interface AiProposalSplit {
  title: string
  rawExcerpt: string
  summary: string
  eventType: EventType
  occurredAt: string
  reason: string
  target: AiSplitTarget
  topicIds: string[]
  tasks: AiProposalTask[]
  closeTaskIds: string[]
}

export interface AiProposal {
  model: string
  generatedAt: string
  splits: AiProposalSplit[]
}

export type AiChatOperation =
  | {
      kind: 'add_project_event'
      projectId: string
      eventType: EventType
      occurredAt: string
      title: string
      content: string
    }
  | {
      kind: 'complete_task'
      taskId: string
    }
  | {
      kind: 'create_task'
      projectId: string | null
      title: string
      description: string
      priority: TaskPriority
      dueDate: string | null
      dueTime?: string | null
    }
  | {
      kind: 'create_note'
      projectId: string | null
      title: string
      bodyMarkdown: string
    }
  | {
      kind: 'create_doc_page'
      projectId: string
      parentId: string | null
      title: string
      bodyMarkdown: string
    }
  | {
      kind: 'update_doc_page'
      pageId: string
      title: string
      bodyMarkdown: string
    }
  | {
      /** Modification d'une tâche ouverte : seuls les champs présents changent. */
      kind: 'update_task'
      taskId: string
      title?: string
      description?: string
      priority?: TaskPriority
      /** Statut hors `done` (terminer une tâche passe par `complete_task`). */
      columnStatus?: Exclude<TaskColumnStatus, 'done'>
      /** `null` efface l'échéance (et l'heure). */
      dueDate?: string | null
      dueTime?: string | null
    }
  | {
      /** Rappel programmé (ADR-029) à une date-heure locale, éventuellement répété. */
      kind: 'create_reminder'
      title: string
      message: string
      at: string
      repeat: ReminderRepeat
      intervalMinutes: number | null
      untilAt: string | null
      taskId: string | null
      projectId: string | null
    }
  | {
      kind: 'delete_reminder'
      reminderId: string
    }
  | {
      /** Propriété typée libre (ADR-031) d'un projet ou d'une tâche, créée ou remplacée. */
      kind: 'set_property'
      entityKind: 'project' | 'task'
      entityId: string
      key: string
      type: PropertyType
      value: PropertyValue
      visibility: PropertyVisibility
    }

/** Statuts qu'une opération `update_task` peut fixer. */
export const UPDATABLE_TASK_STATUSES = ['todo', 'in_progress', 'waiting'] as const

export interface AiChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AiChatPageContext {
  route: string
  projectId?: string
  noteId?: string
  sourceId?: string
}

export interface AiChatPlan {
  model: string
  generatedAt: string
  summary: string
  operations: AiChatOperation[]
}

export type AiChatPlanOutcome =
  { ok: true; plan: AiChatPlan } | { ok: false; reason: AiFailureReason; detail?: string }

/**
 * Post-actions d'une source validée (ADR-028) : répercussions proposées sur la documentation, les
 * tâches et les notes des projets concernés. `operationCount` vaut 0 si rien n'est justifié ;
 * `saved` est faux quand aucune proposition n'a été enregistrée (source sans projet).
 */
export type AiImpactOutcome =
  | { ok: true; operationCount: number; saved: boolean }
  | { ok: false; reason: AiFailureReason; detail?: string }

export interface DailyBriefingSummary {
  id: string
  briefingDate: string
  summaryMarkdown: string
  highlightedTaskIds: string[]
  model: string
  generatedAt: string
}

/** Entrée de l'historique des briefings (le contenu se lit avec `briefingGet { date }`). */
export interface DailyBriefingListItem {
  id: string
  briefingDate: string
  model: string
  generatedAt: string
}

/** Fonctionnalité à l'origine d'un appel IA (suivi de consommation). */
export const AI_USAGE_FEATURES = [
  'test',
  'analysis',
  'chat',
  'briefing',
  'docs',
  'reminders',
  'notes',
] as const
export type AiUsageFeature = (typeof AI_USAGE_FEATURES)[number]

export interface AiUsageTotals {
  calls: number
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  /** Somme des coûts estimés des appels dont le modèle a un tarif connu. */
  costUsd: number
  /** Appels dont le modèle n'a pas de tarif connu (exclus de `costUsd`). */
  unpricedCalls: number
}

export interface AiUsageSummary {
  today: AiUsageTotals
  month: AiUsageTotals
  allTime: AiUsageTotals
  firstRecordedAt: string | null
  monthByFeature: (AiUsageTotals & { feature: AiUsageFeature })[]
  monthByModel: (AiUsageTotals & { model: string })[]
}

/** Reformatage d'une note par l'IA : proposition à relire, jamais enregistrée directement. */
export type AiReformatOutcome =
  { ok: true; markdown: string } | { ok: false; reason: AiFailureReason; detail?: string }

export type AiBriefingOutcome =
  | { ok: true; briefing: DailyBriefingSummary }
  | { ok: false; reason: AiFailureReason; detail?: string }

export type AiDocPageOperation =
  | {
      kind: 'create_page'
      title: string
      parentId: string | null
      bodyMarkdown: string
      reason: string
    }
  | {
      kind: 'update_page'
      pageId: string
      title: string
      bodyMarkdown: string
      reason: string
    }

export interface AiDocProposal {
  model: string
  generatedAt: string
  summary: string
  operations: AiDocPageOperation[]
}

export type AiDocProposalOutcome =
  { ok: true; proposal: AiDocProposal } | { ok: false; reason: AiFailureReason; detail?: string }
