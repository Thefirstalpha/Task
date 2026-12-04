import {
  aiConversationMessagesSchema,
  CONVERSATION_LIMITS,
  type AiConversation,
  type AiConversationSummary,
} from '@shared/ai/conversation'
import type { WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { fail, mapSqliteError, nowIso, ok, projectExists } from './helpers'

interface ConversationRow {
  id: string
  title: string
  project_id: string | null
  messages_json: string
  message_count: number
  created_at: string
  updated_at: string
}

function toSummary(row: Omit<ConversationRow, 'messages_json'>): AiConversationSummary {
  return {
    id: row.id,
    title: row.title,
    projectId: row.project_id,
    messageCount: row.message_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/** Discussions, de la plus récemment poursuivie à la plus ancienne (sans les messages). */
export function listAiConversations(
  db: Db,
  { limit }: WorkspaceInputs['aiConversationsList'],
): WorkspaceResult<AiConversationSummary[]> {
  const rows = db
    .prepare(
      `SELECT id, title, project_id, message_count, created_at, updated_at
       FROM ai_conversation ORDER BY updated_at DESC LIMIT ?`,
    )
    .all(limit ?? CONVERSATION_LIMITS.listLimit) as Omit<ConversationRow, 'messages_json'>[]
  return ok(rows.map(toSummary))
}

export function getAiConversation(
  db: Db,
  { id }: WorkspaceInputs['aiConversationGet'],
): WorkspaceResult<AiConversation> {
  const row = db.prepare('SELECT * FROM ai_conversation WHERE id = ?').get(id) as
    ConversationRow | undefined
  if (!row) return fail('not-found')
  let messages: AiConversation['messages'] = []
  try {
    const parsed = aiConversationMessagesSchema.safeParse(JSON.parse(row.messages_json))
    if (parsed.success) messages = parsed.data
  } catch {
    // Messages illisibles : la discussion reste listée, vide.
  }
  return ok({ ...toSummary(row), messages })
}

/** Crée ou remplace une discussion (l'identifiant est choisi par la bulle au premier message). */
export function saveAiConversation(
  db: Db,
  { id, title, projectId, messages }: WorkspaceInputs['aiConversationSave'],
): WorkspaceResult<null> {
  const project = projectId && projectExists(db, projectId) ? projectId : null
  const now = nowIso()
  try {
    db.prepare(
      `INSERT INTO ai_conversation (
        id, title, project_id, messages_json, message_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        messages_json = excluded.messages_json,
        message_count = excluded.message_count,
        updated_at = excluded.updated_at`,
    ).run(id, title, project, JSON.stringify(messages), messages.length, now, now)
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteAiConversation(
  db: Db,
  { id }: WorkspaceInputs['aiConversationDelete'],
): WorkspaceResult<null> {
  const info = db.prepare('DELETE FROM ai_conversation WHERE id = ?').run(id)
  return info.changes > 0 ? ok(null) : fail('not-found')
}
