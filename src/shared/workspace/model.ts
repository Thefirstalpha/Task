import type { SourceKind, SourceStatus } from '../ingestion/model'

export const PROJECT_STATUSES = ['active', 'paused', 'done', 'archived'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export const EVENT_TYPES = ['email', 'teams', 'meeting', 'decision', 'milestone', 'update'] as const
export type EventType = (typeof EVENT_TYPES)[number]

export const TASK_COLUMN_STATUSES = ['todo', 'in_progress', 'waiting', 'done'] as const
export type TaskColumnStatus = (typeof TASK_COLUMN_STATUSES)[number]

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const
export type TaskPriority = (typeof TASK_PRIORITIES)[number]

export interface ProjectSummary {
  id: string
  name: string
  code: string
  aliases: string[]
  description: string
  status: ProjectStatus
  color: string
  topicIds: string[]
  openTaskCount: number
  noteCount: number
  eventCount: number
  createdAt: string
  updatedAt: string
}

export interface TransverseTopicSummary {
  id: string
  name: string
  description: string
  color: string
  archived: boolean
  projectCount: number
  taskCount: number
  noteCount: number
  eventCount: number
  createdAt: string
  updatedAt: string
}

export interface ProjectEventSummary {
  id: string
  projectId: string
  sourceId: string | null
  eventType: EventType
  occurredAt: string
  title: string
  content: string
  actors: string[]
  sourceRef: string
  topicIds: string[]
  createdAt: string
  updatedAt: string
}

/** Élément d'historique déjà issu d'une source (signalé avant de la réanalyser). */
export interface SourceLinkedEvent {
  id: string
  projectId: string
  projectName: string
  eventType: EventType
  occurredAt: string
  title: string
  content: string
}

export interface NoteSummary {
  id: string
  /** Null pour les notes autonomes / transverses sans projet. */
  projectId: string | null
  title: string
  bodyMarkdown: string
  meetingDate: string | null
  participants: string[]
  pinned: boolean
  archived: boolean
  topicIds: string[]
  createdAt: string
  updatedAt: string
}

export interface TaskChecklistItem {
  id: string
  taskId: string
  label: string
  done: boolean
  position: number
}

/** Longueur maximale d'un commentaire de tâche. */
export const TASK_COMMENT_MAX_CHARS = 5_000

/** `note` : commentaire de suivi · `closing` : motif saisi à la fermeture de la tâche. */
export const TASK_COMMENT_KINDS = ['note', 'closing'] as const
export type TaskCommentKind = (typeof TASK_COMMENT_KINDS)[number]

/** Commentaire daté d'une tâche (journal de suivi, texte brut). */
export interface TaskComment {
  id: string
  taskId: string
  kind: TaskCommentKind
  body: string
  createdAt: string
}

export interface TaskSummary {
  id: string
  /** Null pour les tâches autonomes hors projet (ex. « Répondre au mail de Yannick »). */
  projectId: string | null
  sourceNoteId: string | null
  sourceEventId: string | null
  closedByEventId: string | null
  title: string
  description: string
  columnStatus: TaskColumnStatus
  priority: TaskPriority
  importance: 1 | 2 | 3
  dueDate: string | null
  /** Heure locale `HH:MM` de l'échéance ; toujours accompagnée d'une `dueDate`. */
  dueTime: string | null
  waitingOn: string
  position: number
  completedAt: string | null
  topicIds: string[]
  checklist: TaskChecklistItem[]
  createdAt: string
  updatedAt: string
}

export interface SourceAttachmentSummary {
  id: string
  sourceId: string
  filename: string
  mimeType: string
  sizeBytes: number
  sha256: string
  extractedText: string
  storageRef: string
  isImage: boolean
  createdAt: string
}

export interface SourceItemSummary {
  id: string
  kind: SourceKind
  title: string
  senderOrAuthor: string
  participants: string[]
  occurredAt: string
  rawText: string
  contentHash: string
  externalRef: string
  status: SourceStatus
  attachments: SourceAttachmentSummary[]
  createdAt: string
  updatedAt: string
}

export type TimelineEntryKind = 'event' | 'note' | 'completed_task'

export type ProjectTimelineEntry =
  | { kind: 'event'; id: string; date: string; event: ProjectEventSummary }
  | { kind: 'note'; id: string; date: string; note: NoteSummary }
  | { kind: 'completed_task'; id: string; date: string; task: TaskSummary }

export interface TransverseCrossView {
  topic: TransverseTopicSummary
  projects: ProjectSummary[]
  events: (ProjectEventSummary & { projectName: string; projectColor: string })[]
  notes: (NoteSummary & { projectName: string | null })[]
  tasks: (TaskSummary & { projectName: string | null })[]
}

export interface WorkspaceOverview {
  activeProjectCount: number
  pausedProjectCount: number
  openTaskCount: number
  standaloneOpenTaskCount: number
  noteCount: number
  pendingInboxCount: number
  recentProjects: ProjectSummary[]
  openStandaloneTasks: TaskSummary[]
  priorityTasks: TaskSummary[]
  recentNotes: NoteSummary[]
}

export type WorkspaceError =
  'not-found' | 'duplicate-name' | 'invalid-reference' | 'vault-unavailable' | 'generic'

export type WorkspaceResult<T> = { ok: true; value: T } | { ok: false; error: WorkspaceError }

export type SearchResultKind = 'project' | 'event' | 'note' | 'task' | 'source' | 'doc'

export interface ProjectDocPageSummary {
  id: string
  projectId: string
  parentId: string | null
  title: string
  bodyMarkdown: string
  position: number
  aiSuggested: boolean
  createdAt: string
  updatedAt: string
}

/** Version figée d'une page de doc (titre + corps), enregistrée à chaque modification de contenu. */
export interface ProjectDocRevision {
  id: number
  pageId: string
  title: string
  bodyMarkdown: string
  /** Auteur de la modification : l'utilisateur (éditeur) ou l'IA (proposition / assistant validés). */
  origin: 'user' | 'ai'
  recordedAt: string
}

export interface SearchResultItem {
  kind: SearchResultKind
  id: string
  projectId: string | null
  title: string
  snippet: string
}

export interface WorkspaceExportBundle {
  schemaVersion: 1
  exportedAt: string
  projects: ProjectSummary[]
  topics: TransverseTopicSummary[]
  events: ProjectEventSummary[]
  notes: NoteSummary[]
  tasks: TaskSummary[]
}

/** État d'un rappel de tâche déjà envoyé (anti-répétition, persistant). */
export interface TaskReminderState {
  taskId: string
  lastNotifiedAt: string
  lastKind: 'deadline-soon' | 'critical' | 'routine'
  /** Échéance notée au moment du rappel (`AAAA-MM-JJ HH:MM`), vide si aucune. */
  lastDueKey: string
}
