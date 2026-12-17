import { z } from 'zod'
import { isValidIsoDate, isValidIsoTime } from '../dates'
import {
  aiChatOperationSchema,
  aiDocPageOperationSchema,
  aiDocProposalSchema,
  aiImpactPlanSchema,
  aiProposalSchema,
} from '../ai/schemas'
import { aiConversationMessagesSchema, CONVERSATION_LIMITS } from '../ai/conversation'
import { sourceExtractSchema } from '../ai/extract'
import {
  normalizePropertyValue,
  PROPERTY_ENTITY_KINDS,
  PROPERTY_LIMITS,
  PROPERTY_TYPES,
  PROPERTY_VISIBILITIES,
  propertyValueSchema,
} from '../properties'
import { AI_PROVIDERS, AI_USAGE_FEATURES } from '../ai/model'
import { SOURCE_STATUSES } from '../ingestion/model'
import {
  isValidLocalDateTime,
  REMINDER_INTERVAL_LIMITS,
  REMINDER_REPEATS,
} from '../scheduled-reminders'
import { UUID_PATTERN } from '../uuid'
import { WORK_CONTEXT_MAX_CHARS } from '../work-context'
import {
  EVENT_TYPES,
  PROJECT_STATUSES,
  TASK_COLUMN_STATUSES,
  TASK_COMMENT_MAX_CHARS,
  TASK_PRIORITIES,
} from './model'

const idSchema = z.string().regex(UUID_PATTERN)
const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const isoDateSchema = z.string().refine(isValidIsoDate, 'Date ISO attendue (AAAA-MM-JJ)')
const isoTimeSchema = z.string().refine(isValidIsoTime, 'Heure attendue (HH:MM)')
const shortText = (max: number) => z.string().trim().min(1).max(max)
const optionalText = (max: number) => z.string().trim().max(max)
const localDateTimeSchema = z
  .string()
  .refine(isValidLocalDateTime, 'Date-heure locale attendue (AAAA-MM-JJTHH:MM)')
const intervalSchema = z
  .number()
  .int()
  .min(REMINDER_INTERVAL_LIMITS.min)
  .max(REMINDER_INTERVAL_LIMITS.max)
const stringList = (maxItems: number, maxLen: number) =>
  z.array(z.string().trim().min(1).max(maxLen)).max(maxItems)

const manualCommitItemSchema = z.strictObject({
  projectId: idSchema.nullable(),
  /** Création d'un nouveau projet dans la même transaction (exclusif avec `projectId`). */
  newProject: z
    .strictObject({
      name: shortText(120),
      description: optionalText(2_000).optional(),
      aliases: stringList(30, 80).optional(),
    })
    .optional(),
  /** Tâches ouvertes à clore par cette source (ex. e-mail de réponse). */
  closeTaskIds: z.array(idSchema).max(50).optional(),
  event: z
    .strictObject({
      eventType: z.enum(EVENT_TYPES),
      occurredAt: isoDateSchema,
      title: shortText(200),
      content: z.string().trim().max(50_000).optional(),
      actors: stringList(50, 100).optional(),
      topicIds: z.array(idSchema).max(30).optional(),
    })
    .optional(),
  note: z
    .strictObject({
      title: shortText(200),
      bodyMarkdown: z.string().max(200_000),
      meetingDate: isoDateSchema.nullable().optional(),
      participants: stringList(50, 100).optional(),
      topicIds: z.array(idSchema).max(30).optional(),
    })
    .optional(),
  tasks: z
    .array(
      z.strictObject({
        title: shortText(200),
        description: optionalText(5_000).optional(),
        priority: z.enum(TASK_PRIORITIES).optional(),
        importance: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
        dueDate: isoDateSchema.nullable().optional(),
        dueTime: isoTimeSchema.nullable().optional(),
        waitingOn: optionalText(120).optional(),
        topicIds: z.array(idSchema).max(30).optional(),
      }),
    )
    .max(50)
    .optional(),
})

export const WORKSPACE_INPUTS = {
  workspaceOverview: z.strictObject({}),

  projectsList: z.strictObject({
    includeArchived: z.boolean().optional(),
  }),
  projectGet: z.strictObject({
    id: idSchema,
  }),
  projectCreate: z.strictObject({
    name: shortText(120),
    code: optionalText(16).optional(),
    aliases: stringList(30, 80).optional(),
    description: optionalText(2_000).optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    color: colorSchema,
    topicIds: z.array(idSchema).max(30).optional(),
  }),
  projectUpdate: z.strictObject({
    id: idSchema,
    name: shortText(120).optional(),
    code: optionalText(16).optional(),
    aliases: stringList(30, 80).optional(),
    description: optionalText(2_000).optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    color: colorSchema.optional(),
    topicIds: z.array(idSchema).max(30).optional(),
  }),
  projectDelete: z.strictObject({
    id: idSchema,
  }),

  topicsList: z.strictObject({
    includeArchived: z.boolean().optional(),
  }),
  topicCreate: z.strictObject({
    name: shortText(80),
    description: optionalText(500).optional(),
    color: colorSchema,
  }),
  topicUpdate: z.strictObject({
    id: idSchema,
    name: shortText(80).optional(),
    description: optionalText(500).optional(),
    color: colorSchema.optional(),
    archived: z.boolean().optional(),
  }),
  topicDelete: z.strictObject({
    id: idSchema,
  }),
  topicCrossView: z.strictObject({
    topicId: idSchema,
  }),

  tasksList: z.strictObject({
    projectId: idSchema.nullable().optional(),
    topicId: idSchema.optional(),
    status: z.enum(TASK_COLUMN_STATUSES).optional(),
    includeDone: z.boolean().optional(),
  }),
  taskCreate: z.strictObject({
    projectId: idSchema.nullable().optional(),
    sourceNoteId: idSchema.nullable().optional(),
    sourceEventId: idSchema.nullable().optional(),
    title: shortText(200),
    description: optionalText(5_000).optional(),
    columnStatus: z.enum(TASK_COLUMN_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    importance: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    dueDate: isoDateSchema.nullable().optional(),
    dueTime: isoTimeSchema.nullable().optional(),
    waitingOn: optionalText(120).optional(),
    topicIds: z.array(idSchema).max(30).optional(),
  }),
  taskUpdate: z.strictObject({
    id: idSchema,
    projectId: idSchema.nullable().optional(),
    title: shortText(200).optional(),
    description: optionalText(5_000).optional(),
    columnStatus: z.enum(TASK_COLUMN_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    importance: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    dueDate: isoDateSchema.nullable().optional(),
    dueTime: isoTimeSchema.nullable().optional(),
    waitingOn: optionalText(120).optional(),
    position: z.number().int().min(0).max(1_000_000).optional(),
    topicIds: z.array(idSchema).max(30).optional(),
    /** Motif de fermeture, accepté seulement quand la mise à jour passe la tâche à `done`. */
    closingComment: optionalText(TASK_COMMENT_MAX_CHARS).optional(),
  }),
  taskDelete: z.strictObject({
    id: idSchema,
  }),
  taskChecklistAdd: z.strictObject({
    taskId: idSchema,
    label: shortText(200),
  }),
  taskChecklistToggle: z.strictObject({
    id: idSchema,
    done: z.boolean(),
  }),
  taskChecklistDelete: z.strictObject({
    id: idSchema,
  }),
  taskCommentsList: z.strictObject({
    taskId: idSchema,
  }),
  taskCommentAdd: z.strictObject({
    taskId: idSchema,
    body: shortText(TASK_COMMENT_MAX_CHARS),
  }),
  taskCommentDelete: z.strictObject({
    id: idSchema,
  }),

  notesList: z.strictObject({
    projectId: idSchema.nullable().optional(),
    topicId: idSchema.optional(),
    includeArchived: z.boolean().optional(),
  }),
  noteGet: z.strictObject({
    id: idSchema,
  }),
  noteCreate: z.strictObject({
    projectId: idSchema.nullable().optional(),
    title: shortText(200),
    bodyMarkdown: z.string().max(200_000).optional(),
    meetingDate: isoDateSchema.nullable().optional(),
    participants: stringList(50, 100).optional(),
    pinned: z.boolean().optional(),
    topicIds: z.array(idSchema).max(30).optional(),
  }),
  noteUpdate: z.strictObject({
    id: idSchema,
    projectId: idSchema.nullable().optional(),
    title: shortText(200).optional(),
    bodyMarkdown: z.string().max(200_000).optional(),
    meetingDate: isoDateSchema.nullable().optional(),
    participants: stringList(50, 100).optional(),
    pinned: z.boolean().optional(),
    archived: z.boolean().optional(),
    topicIds: z.array(idSchema).max(30).optional(),
  }),
  noteDelete: z.strictObject({
    id: idSchema,
  }),

  projectEventsList: z.strictObject({
    projectId: idSchema,
    eventType: z.enum(EVENT_TYPES).optional(),
    topicId: idSchema.optional(),
  }),
  projectEventGet: z.strictObject({
    id: idSchema,
  }),
  sourceEventsList: z.strictObject({
    sourceId: idSchema,
  }),
  projectEventCreate: z.strictObject({
    projectId: idSchema,
    sourceId: idSchema.nullable().optional(),
    eventType: z.enum(EVENT_TYPES),
    occurredAt: isoDateSchema,
    title: shortText(200),
    content: z.string().trim().max(50_000).optional(),
    actors: stringList(50, 100).optional(),
    sourceRef: optionalText(500).optional(),
    topicIds: z.array(idSchema).max(30).optional(),
  }),
  projectEventUpdate: z.strictObject({
    id: idSchema,
    eventType: z.enum(EVENT_TYPES).optional(),
    occurredAt: isoDateSchema.optional(),
    title: shortText(200).optional(),
    content: z.string().trim().max(50_000).optional(),
    actors: stringList(50, 100).optional(),
    sourceRef: optionalText(500).optional(),
    topicIds: z.array(idSchema).max(30).optional(),
  }),
  projectEventDelete: z.strictObject({
    id: idSchema,
  }),

  projectTimeline: z.strictObject({
    projectId: idSchema,
    filterKind: z.enum(['all', 'event', 'note', 'completed_task']).optional(),
    eventType: z.enum(EVENT_TYPES).optional(),
    topicId: idSchema.optional(),
    query: optionalText(120).optional(),
  }),

  sourcesList: z.strictObject({
    status: z.enum(SOURCE_STATUSES).optional(),
  }),
  sourceGet: z.strictObject({
    id: idSchema,
  }),
  sourceUpdateStatus: z.strictObject({
    id: idSchema,
    status: z.enum(SOURCE_STATUSES),
  }),
  sourceDelete: z.strictObject({
    id: idSchema,
  }),
  sourceCommitManual: z.strictObject({
    sourceId: idSchema,
    markProcessed: z.boolean().optional(),
    items: z.array(manualCommitItemSchema).min(1).max(20),
  }),
  sourceAnalysisGet: z.strictObject({
    sourceId: idSchema,
  }),
  sourceAnalysisSave: z.strictObject({
    sourceId: idSchema,
    proposal: aiProposalSchema,
  }),
  sourceAnalysisDelete: z.strictObject({
    sourceId: idSchema,
  }),
  sourceExtractGet: z.strictObject({
    sourceId: idSchema,
  }),
  sourceExtractSave: z.strictObject({
    sourceId: idSchema,
    extract: sourceExtractSchema,
  }),
  workspaceSearch: z.strictObject({
    query: z.string().trim().max(200),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  briefingGet: z.strictObject({
    date: isoDateSchema.optional(),
  }),
  briefingSave: z.strictObject({
    briefingDate: isoDateSchema,
    summaryMarkdown: z.string().max(40_000),
    highlightedTaskIds: z.array(idSchema).max(30),
    model: z.string().trim().min(1).max(100),
  }),
  taskRemindersList: z.strictObject({}),
  taskRemindersRecord: z.strictObject({
    items: z
      .array(
        z.strictObject({
          taskId: idSchema,
          kind: z.enum(['deadline-soon', 'critical', 'routine']),
          dueKey: z.string().max(20),
        }),
      )
      .max(30),
  }),
  entityPropertiesList: z.strictObject({
    entityKind: z.enum(PROPERTY_ENTITY_KINDS),
    entityIds: z.array(idSchema).min(1).max(200),
    includeHidden: z.boolean().optional(),
  }),
  entityPropertySet: z
    .strictObject({
      entityKind: z.enum(PROPERTY_ENTITY_KINDS),
      entityId: idSchema,
      key: shortText(PROPERTY_LIMITS.keyChars),
      type: z.enum(PROPERTY_TYPES),
      value: propertyValueSchema,
      visibility: z.enum(PROPERTY_VISIBILITIES).optional(),
    })
    .refine((input) => normalizePropertyValue(input.type, input.value) !== null, {
      message: 'Valeur incompatible avec le type de la propriété',
    }),
  entityPropertyDelete: z.strictObject({
    id: idSchema,
  }),
  entityPropertyKeys: z.strictObject({
    entityKind: z.enum(PROPERTY_ENTITY_KINDS),
  }),
  aiConversationsList: z.strictObject({
    limit: z.number().int().min(1).max(CONVERSATION_LIMITS.listLimit).optional(),
  }),
  aiConversationGet: z.strictObject({
    id: idSchema,
  }),
  aiConversationSave: z.strictObject({
    id: idSchema,
    title: shortText(CONVERSATION_LIMITS.maxTitleChars),
    projectId: idSchema.nullable().optional(),
    messages: aiConversationMessagesSchema,
  }),
  aiConversationDelete: z.strictObject({
    id: idSchema,
  }),
  scheduledRemindersList: z.strictObject({
    includeInactive: z.boolean().optional(),
  }),
  scheduledReminderCreate: z
    .strictObject({
      title: shortText(200),
      message: optionalText(2_000).optional(),
      taskId: idSchema.nullable().optional(),
      projectId: idSchema.nullable().optional(),
      at: localDateTimeSchema,
      repeat: z.enum(REMINDER_REPEATS),
      intervalMinutes: intervalSchema.nullable().optional(),
      untilAt: localDateTimeSchema.nullable().optional(),
    })
    .refine((input) => input.repeat !== 'interval' || typeof input.intervalMinutes === 'number'),
  scheduledReminderUpdate: z.strictObject({
    id: idSchema,
    title: shortText(200).optional(),
    message: optionalText(2_000).optional(),
    at: localDateTimeSchema.optional(),
    repeat: z.enum(REMINDER_REPEATS).optional(),
    intervalMinutes: intervalSchema.nullable().optional(),
    untilAt: localDateTimeSchema.nullable().optional(),
    active: z.boolean().optional(),
  }),
  scheduledReminderDelete: z.strictObject({
    id: idSchema,
  }),
  scheduledRemindersFire: z.strictObject({
    ids: z.array(idSchema).min(1).max(50),
    now: localDateTimeSchema,
  }),
  briefingsList: z.strictObject({
    limit: z.number().int().min(1).max(366).optional(),
  }),
  aiUsageRecord: z.strictObject({
    feature: z.enum(AI_USAGE_FEATURES),
    provider: z.enum(AI_PROVIDERS),
    model: z.string().trim().min(1).max(100),
    inputTokens: z.number().int().min(0).max(100_000_000),
    outputTokens: z.number().int().min(0).max(100_000_000),
    cacheReadTokens: z.number().int().min(0).max(100_000_000),
    cacheWriteTokens: z.number().int().min(0).max(100_000_000),
  }),
  aiUsageSummary: z.strictObject({}),
  aiUsagePurge: z.strictObject({
    keepMonths: z.number().int().min(1).max(120).nullable(),
  }),
  aiChatApply: z.strictObject({
    operations: z.array(aiChatOperationSchema).min(1).max(30),
  }),
  sourceImpactGet: z.strictObject({
    sourceId: idSchema,
  }),
  sourceImpactSave: z.strictObject({
    sourceId: idSchema,
    plan: aiImpactPlanSchema,
  }),
  sourceImpactDelete: z.strictObject({
    sourceId: idSchema,
  }),
  projectDocsList: z.strictObject({
    projectId: idSchema,
  }),
  projectDocGet: z.strictObject({
    id: idSchema,
  }),
  projectDocRevisionsList: z.strictObject({
    pageId: idSchema,
  }),
  projectDocCreate: z.strictObject({
    projectId: idSchema,
    parentId: idSchema.nullable().optional(),
    title: shortText(200),
    bodyMarkdown: z.string().max(200_000).optional(),
    position: z.number().int().min(0).max(100_000).optional(),
  }),
  projectDocUpdate: z.strictObject({
    id: idSchema,
    parentId: idSchema.nullable().optional(),
    title: shortText(200).optional(),
    bodyMarkdown: z.string().max(200_000).optional(),
    position: z.number().int().min(0).max(100_000).optional(),
  }),
  projectDocDelete: z.strictObject({
    id: idSchema,
  }),
  projectDocProposalGet: z.strictObject({
    projectId: idSchema,
  }),
  projectDocProposalSave: z.strictObject({
    projectId: idSchema,
    proposal: aiDocProposalSchema,
  }),
  projectDocProposalDelete: z.strictObject({
    projectId: idSchema,
  }),
  projectDocProposalApply: z.strictObject({
    projectId: idSchema,
    operations: z.array(aiDocPageOperationSchema).min(1).max(15),
  }),
  workContextGet: z.strictObject({}),
  workContextSave: z.strictObject({
    contentMarkdown: z.string().max(WORK_CONTEXT_MAX_CHARS),
  }),
} as const

export type WorkspaceInputs = {
  [K in keyof typeof WORKSPACE_INPUTS]: z.infer<(typeof WORKSPACE_INPUTS)[K]>
}
