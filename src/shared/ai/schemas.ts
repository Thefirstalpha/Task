import { z } from 'zod'
import { isValidIsoDate, isValidIsoTime } from '../dates'
import { EVENT_TYPES, TASK_PRIORITIES } from '../workspace/model'
import {
  normalizePropertyValue,
  PROPERTY_LIMITS,
  PROPERTY_TYPES,
  PROPERTY_VISIBILITIES,
  propertyValueSchema,
} from '../properties'
import {
  isValidLocalDateTime,
  REMINDER_INTERVAL_LIMITS,
  REMINDER_REPEATS,
} from '../scheduled-reminders'
import { UUID_PATTERN } from '../uuid'
import {
  AI_AUTH_MODES,
  AI_HELPER_SOURCES,
  AI_LIMITS,
  AI_PROVIDERS,
  UPDATABLE_TASK_STATUSES,
} from './model'

const idSchema = z.string().regex(UUID_PATTERN)
const isoDateSchema = z.string().refine(isValidIsoDate)
const isoTimeSchema = z.string().refine(isValidIsoTime, 'Heure attendue (HH:MM)')

export const aiConfigPatchSchema = z.strictObject({
  enabled: z.boolean().optional(),
  provider: z.enum(AI_PROVIDERS).optional(),
  baseUrl: z.string().trim().max(300).optional(),
  model: z.string().trim().min(1).max(100).optional(),
  authMode: z.enum(AI_AUTH_MODES).optional(),
  token: z.string().max(4000).optional(),
  helperCommand: z.string().max(4000).optional(),
  helperSource: z.enum(AI_HELPER_SOURCES).optional(),
})

export const aiAnalyzeInputSchema = z.strictObject({ sourceId: idSchema })

export const aiChatContextSchema = z.strictObject({
  route: z.string().trim().min(1).max(200),
  projectId: idSchema.optional(),
  noteId: idSchema.optional(),
  sourceId: idSchema.optional(),
})

export const aiChatMessageSchema = z.strictObject({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(4_000),
})

export const aiChatPromptSchema = z.strictObject({
  message: z.string().trim().min(1).max(4_000),
  history: z.array(aiChatMessageSchema).max(20).optional(),
  context: aiChatContextSchema.optional(),
})

export const aiBriefingGenerateSchema = z.strictObject({
  force: z.boolean().optional(),
})

export const aiReformatNoteSchema = z.strictObject({
  projectId: idSchema.nullable(),
  title: z.string().max(200),
  bodyMarkdown: z.string().min(1).max(200_000),
  kind: z.enum(['note', 'fact']).optional(),
})

export const aiProjectDocsPromptSchema = z.strictObject({
  projectId: idSchema,
  triggerHint: z.string().trim().max(500).optional(),
})

export const aiDocPageOperationSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('create_page'),
    title: z.string().trim().min(1).max(200),
    parentId: idSchema.nullable(),
    bodyMarkdown: z.string().max(200_000),
    reason: z.string().max(600),
  }),
  z.strictObject({
    kind: z.literal('update_page'),
    pageId: idSchema,
    title: z.string().trim().min(1).max(200),
    bodyMarkdown: z.string().max(200_000),
    reason: z.string().max(600),
  }),
])

export const aiDocProposalSchema = z.strictObject({
  model: z.string().max(100),
  generatedAt: z.string().max(40),
  summary: z.string().max(1_000),
  operations: z.array(aiDocPageOperationSchema).max(15),
})

export const aiChatOperationSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('add_project_event'),
    projectId: idSchema,
    eventType: z.enum(EVENT_TYPES),
    occurredAt: isoDateSchema,
    title: z.string().trim().min(1).max(200),
    content: z.string().max(20_000),
  }),
  z.strictObject({
    kind: z.literal('complete_task'),
    taskId: idSchema,
  }),
  z.strictObject({
    kind: z.literal('create_task'),
    projectId: idSchema.nullable(),
    title: z.string().trim().min(1).max(200),
    description: z.string().max(5_000),
    priority: z.enum(TASK_PRIORITIES),
    dueDate: isoDateSchema.nullable(),
    dueTime: isoTimeSchema.nullable().optional(),
  }),
  z.strictObject({
    kind: z.literal('create_note'),
    projectId: idSchema.nullable(),
    title: z.string().trim().min(1).max(200),
    bodyMarkdown: z.string().max(200_000),
  }),
  z.strictObject({
    kind: z.literal('create_doc_page'),
    projectId: idSchema,
    parentId: idSchema.nullable(),
    title: z.string().trim().min(1).max(200),
    bodyMarkdown: z.string().max(200_000),
  }),
  z.strictObject({
    kind: z.literal('update_doc_page'),
    pageId: idSchema,
    title: z.string().trim().min(1).max(200),
    bodyMarkdown: z.string().max(200_000),
  }),
  z
    .strictObject({
      kind: z.literal('update_task'),
      taskId: idSchema,
      title: z.string().trim().min(1).max(200).optional(),
      description: z.string().max(5_000).optional(),
      priority: z.enum(TASK_PRIORITIES).optional(),
      columnStatus: z.enum(UPDATABLE_TASK_STATUSES).optional(),
      dueDate: isoDateSchema.nullable().optional(),
      dueTime: isoTimeSchema.nullable().optional(),
    })
    // Une heure n'a de sens qu'avec une date fournie dans la même opération.
    .refine((op) => op.dueTime == null || typeof op.dueDate === 'string'),
  z
    .strictObject({
      kind: z.literal('create_reminder'),
      title: z.string().trim().min(1).max(200),
      message: z.string().max(2_000),
      at: z.string().refine(isValidLocalDateTime),
      repeat: z.enum(REMINDER_REPEATS),
      intervalMinutes: z
        .number()
        .int()
        .min(REMINDER_INTERVAL_LIMITS.min)
        .max(REMINDER_INTERVAL_LIMITS.max)
        .nullable(),
      untilAt: z.string().refine(isValidLocalDateTime).nullable(),
      taskId: idSchema.nullable(),
      projectId: idSchema.nullable(),
    })
    .refine((op) => op.repeat !== 'interval' || op.intervalMinutes !== null),
  z.strictObject({
    kind: z.literal('delete_reminder'),
    reminderId: idSchema,
  }),
  z
    .strictObject({
      kind: z.literal('set_property'),
      entityKind: z.enum(['project', 'task']),
      entityId: idSchema,
      key: z.string().trim().min(1).max(PROPERTY_LIMITS.keyChars),
      type: z.enum(PROPERTY_TYPES),
      value: propertyValueSchema,
      visibility: z.enum(PROPERTY_VISIBILITIES),
    })
    .refine((op) => normalizePropertyValue(op.type, op.value) !== null),
])

/** Proposition de post-actions d'une source (ADR-028), enregistrée jusqu'à application ou rejet. */
export const aiImpactPlanSchema = z.strictObject({
  model: z.string().max(100),
  generatedAt: z.string().max(40),
  summary: z.string().max(8_000),
  operations: z.array(aiChatOperationSchema).max(30),
})

export const aiProposalSchema = z.strictObject({
  model: z.string().max(100),
  generatedAt: z.string().max(40),
  splits: z
    .array(
      z.strictObject({
        title: z.string().trim().min(1).max(200),
        rawExcerpt: z.string().max(4_000),
        summary: z.string().max(20_000),
        eventType: z.enum(EVENT_TYPES),
        occurredAt: isoDateSchema,
        reason: z.string().max(600),
        target: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('project'), projectId: idSchema }),
          z.strictObject({
            kind: z.literal('new_project'),
            name: z.string().trim().min(1).max(120),
            description: z.string().max(2_000),
            aliases: z.array(z.string().trim().min(1).max(80)).max(30),
          }),
          z.strictObject({ kind: z.literal('transverse') }),
        ]),
        topicIds: z.array(idSchema).max(30),
        tasks: z
          .array(
            z.strictObject({
              title: z.string().trim().min(1).max(200),
              description: z.string().max(5_000),
              priority: z.enum(TASK_PRIORITIES),
              dueDate: isoDateSchema.nullable(),
              dueTime: isoTimeSchema.nullable().optional(),
            }),
          )
          .max(AI_LIMITS.maxTasksPerSplit),
        closeTaskIds: z.array(idSchema).max(50),
      }),
    )
    .min(1)
    .max(AI_LIMITS.maxSplits),
})
