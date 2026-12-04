import { z } from 'zod'

/**
 * Historique des conversations de la bulle IA (ADR-030) : chaque discussion est conservée
 * localement (base chiffrée), avec ses messages et la trace des actions appliquées.
 */

export const CONVERSATION_LIMITS = {
  maxMessages: 400,
  maxContentChars: 40_000,
  maxTitleChars: 120,
  listLimit: 200,
} as const

export type AiConversationEntry =
  | { role: 'user' | 'assistant'; content: string }
  /** Trace des actions validées (affichée dans le fil, jamais renvoyée à l'IA). */
  | { role: 'applied'; operations: string[]; skipped: number; summary: string }

export interface AiConversationSummary {
  id: string
  title: string
  projectId: string | null
  messageCount: number
  createdAt: string
  updatedAt: string
}

export interface AiConversation extends AiConversationSummary {
  messages: AiConversationEntry[]
}

export const aiConversationEntrySchema = z.union([
  z.strictObject({
    role: z.enum(['user', 'assistant']),
    content: z.string().max(CONVERSATION_LIMITS.maxContentChars),
  }),
  z.strictObject({
    role: z.literal('applied'),
    operations: z.array(z.string().max(2_000)).max(60),
    skipped: z.number().int().min(0).max(1_000),
    summary: z.string().max(2_000),
  }),
])

export const aiConversationMessagesSchema = z
  .array(aiConversationEntrySchema)
  .max(CONVERSATION_LIMITS.maxMessages)

/** Titre d'une discussion : sa première question, sur une ligne. */
export function conversationTitleOf(messages: readonly AiConversationEntry[]): string {
  const first = messages.find((entry) => entry.role === 'user')
  const text = first && 'content' in first ? first.content.replace(/\s+/g, ' ').trim() : ''
  if (!text) return 'Discussion'
  return text.length > CONVERSATION_LIMITS.maxTitleChars
    ? `${text.slice(0, CONVERSATION_LIMITS.maxTitleChars - 1)}…`
    : text
}
