/**
 * Contrat du domaine Workspace : une méthode = un canal IPC = une fonction preload (`window.task.workspace`).
 */
import type {
  AiChatPlan,
  AiDocProposal,
  AiProposal,
  AiUsageSummary,
  DailyBriefingListItem,
  DailyBriefingSummary,
} from '../ai/model'
import type { AiConversation, AiConversationSummary } from '../ai/conversation'
import type { SourceExtract } from '../ai/extract'
import type { EntityProperty, PropertyKeyUsage } from '../properties'
import type { ScheduledReminder } from '../scheduled-reminders'
import type { WorkContext } from '../work-context'
import type {
  NoteSummary,
  ProjectDocPageSummary,
  ProjectDocRevision,
  ProjectEventSummary,
  ProjectSummary,
  ProjectTimelineEntry,
  SearchResultItem,
  SourceItemSummary,
  SourceLinkedEvent,
  TaskComment,
  TaskReminderState,
  TaskSummary,
  TransverseCrossView,
  TransverseTopicSummary,
  WorkspaceOverview,
  WorkspaceResult,
} from './model'
import type { WorkspaceInputs } from './schemas'

export interface WorkspaceOutputs {
  workspaceOverview: WorkspaceOverview
  projectsList: ProjectSummary[]
  projectGet: ProjectSummary
  projectCreate: { id: string }
  projectUpdate: null
  projectDelete: null
  topicsList: TransverseTopicSummary[]
  topicCreate: { id: string }
  topicUpdate: null
  topicDelete: null
  topicCrossView: TransverseCrossView
  tasksList: TaskSummary[]
  taskCreate: { id: string }
  taskUpdate: null
  taskDelete: null
  taskChecklistAdd: { id: string }
  taskChecklistToggle: null
  taskChecklistDelete: null
  taskCommentsList: TaskComment[]
  taskCommentAdd: { id: string }
  taskCommentDelete: null
  notesList: NoteSummary[]
  noteGet: NoteSummary
  noteCreate: { id: string }
  noteUpdate: null
  noteDelete: null
  projectEventsList: ProjectEventSummary[]
  projectEventGet: ProjectEventSummary
  sourceEventsList: SourceLinkedEvent[]
  projectEventCreate: { id: string }
  projectEventUpdate: null
  projectEventDelete: null
  projectTimeline: ProjectTimelineEntry[]
  sourcesList: SourceItemSummary[]
  sourceGet: SourceItemSummary
  sourceUpdateStatus: null
  sourceDelete: null
  sourceCommitManual: {
    eventIds: string[]
    noteIds: string[]
    taskIds: string[]
    projectIds: string[]
    closedTaskIds: string[]
  }
  sourceAnalysisGet: AiProposal | null
  sourceAnalysisSave: null
  sourceAnalysisDelete: null
  sourceExtractGet: SourceExtract
  sourceExtractSave: null
  workspaceSearch: SearchResultItem[]
  briefingGet: DailyBriefingSummary | null
  briefingSave: DailyBriefingSummary
  briefingsList: DailyBriefingListItem[]
  taskRemindersList: TaskReminderState[]
  taskRemindersRecord: null
  aiUsageRecord: null
  aiUsageSummary: AiUsageSummary
  aiUsagePurge: { deleted: number }
  aiChatApply: {
    eventIds: string[]
    noteIds: string[]
    createdTaskIds: string[]
    completedTaskIds: string[]
    createdDocPageIds: string[]
    updatedDocPageIds: string[]
    updatedTaskIds: string[]
    createdReminderIds: string[]
    deletedReminderIds: string[]
    propertyIds: string[]
  }
  entityPropertiesList: EntityProperty[]
  entityPropertySet: { id: string }
  entityPropertyDelete: null
  entityPropertyKeys: PropertyKeyUsage[]
  aiConversationsList: AiConversationSummary[]
  aiConversationGet: AiConversation
  aiConversationSave: null
  aiConversationDelete: null
  scheduledRemindersList: ScheduledReminder[]
  scheduledReminderCreate: { id: string }
  scheduledReminderUpdate: null
  scheduledReminderDelete: null
  scheduledRemindersFire: { advanced: number; finished: number }
  sourceImpactGet: AiChatPlan | null
  sourceImpactSave: null
  sourceImpactDelete: null
  projectDocsList: ProjectDocPageSummary[]
  projectDocGet: ProjectDocPageSummary
  projectDocRevisionsList: ProjectDocRevision[]
  projectDocCreate: { id: string }
  projectDocUpdate: null
  projectDocDelete: null
  projectDocProposalGet: AiDocProposal | null
  projectDocProposalSave: null
  projectDocProposalDelete: null
  projectDocProposalApply: { createdPageIds: string[]; updatedPageIds: string[] }
  workContextGet: WorkContext
  workContextSave: WorkContext
}

export type WorkspaceMethod = keyof WorkspaceOutputs
export type WorkspaceInput<M extends WorkspaceMethod> = WorkspaceInputs[M]
export type WorkspaceOutput<M extends WorkspaceMethod> = WorkspaceOutputs[M]

export const WORKSPACE_METHODS = [
  'workspaceOverview',
  'projectsList',
  'projectGet',
  'projectCreate',
  'projectUpdate',
  'projectDelete',
  'topicsList',
  'topicCreate',
  'topicUpdate',
  'topicDelete',
  'topicCrossView',
  'tasksList',
  'taskCreate',
  'taskUpdate',
  'taskDelete',
  'taskChecklistAdd',
  'taskChecklistToggle',
  'taskChecklistDelete',
  'taskCommentsList',
  'taskCommentAdd',
  'taskCommentDelete',
  'notesList',
  'noteGet',
  'noteCreate',
  'noteUpdate',
  'noteDelete',
  'projectEventsList',
  'projectEventGet',
  'sourceEventsList',
  'projectEventCreate',
  'projectEventUpdate',
  'projectEventDelete',
  'projectTimeline',
  'sourcesList',
  'sourceGet',
  'sourceUpdateStatus',
  'sourceDelete',
  'sourceCommitManual',
  'sourceAnalysisGet',
  'sourceAnalysisSave',
  'sourceAnalysisDelete',
  'sourceExtractGet',
  'sourceExtractSave',
  'workspaceSearch',
  'briefingGet',
  'briefingSave',
  'briefingsList',
  'taskRemindersList',
  'taskRemindersRecord',
  'aiUsageRecord',
  'aiUsageSummary',
  'aiUsagePurge',
  'aiChatApply',
  'sourceImpactGet',
  'sourceImpactSave',
  'entityPropertiesList',
  'entityPropertySet',
  'entityPropertyDelete',
  'entityPropertyKeys',
  'aiConversationsList',
  'aiConversationGet',
  'aiConversationSave',
  'aiConversationDelete',
  'scheduledRemindersList',
  'scheduledReminderCreate',
  'scheduledReminderUpdate',
  'scheduledReminderDelete',
  'scheduledRemindersFire',
  'sourceImpactDelete',
  'projectDocsList',
  'projectDocGet',
  'projectDocRevisionsList',
  'projectDocCreate',
  'projectDocUpdate',
  'projectDocDelete',
  'projectDocProposalGet',
  'projectDocProposalSave',
  'projectDocProposalDelete',
  'projectDocProposalApply',
  'workContextGet',
  'workContextSave',
] as const satisfies readonly WorkspaceMethod[]

type Missing = Exclude<WorkspaceMethod, (typeof WORKSPACE_METHODS)[number]>
const exhaustive: Missing extends never ? true : Missing = true
void exhaustive

/** Méthodes en lecture seule : n'invalident pas le cache React Query. */
export const WORKSPACE_QUERIES: ReadonlySet<WorkspaceMethod> = new Set<WorkspaceMethod>([
  'workspaceOverview',
  'projectsList',
  'projectGet',
  'topicsList',
  'topicCrossView',
  'tasksList',
  'taskCommentsList',
  'notesList',
  'noteGet',
  'projectEventsList',
  'projectEventGet',
  'sourceEventsList',
  'projectTimeline',
  'sourcesList',
  'sourceGet',
  'sourceAnalysisGet',
  'sourceExtractGet',
  'workspaceSearch',
  'briefingGet',
  'briefingsList',
  'taskRemindersList',
  'aiUsageSummary',
  'sourceImpactGet',
  'scheduledRemindersList',
  'aiConversationsList',
  'aiConversationGet',
  'entityPropertiesList',
  'entityPropertyKeys',
  'projectDocsList',
  'projectDocGet',
  'projectDocRevisionsList',
  'projectDocProposalGet',
  'workContextGet',
])

export function workspaceChannel(method: WorkspaceMethod): string {
  return `task:workspace:${method}`
}

export type WorkspaceClient = {
  readonly [M in WorkspaceMethod]: (
    input: WorkspaceInput<M>,
  ) => Promise<WorkspaceResult<WorkspaceOutput<M>>>
}
