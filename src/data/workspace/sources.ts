import { buildLocalExtract } from '@shared/ai/extract'
import type { SourceKind } from '@shared/ingestion/model'
import { uuidv7 } from '@shared/uuid'
import { PALETTE } from '@shared/workspace/palette'
import type {
  SourceAttachmentSummary,
  SourceItemSummary,
  WorkspaceResult,
} from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { insertSourceExtract } from './extract'
import {
  fail,
  mapSqliteError,
  nowIso,
  ok,
  parseStringArray,
  projectExists,
  replaceTopicLinks,
  topicsExist,
} from './helpers'

export interface CreateIngestedAttachmentInput {
  filename: string
  mimeType: string
  sizeBytes: number
  sha256: string
  extractedText: string
  storageRef: string
  isImage: boolean
}

export interface CreateIngestedSourceInput {
  kind: SourceKind
  title: string
  senderOrAuthor: string
  participants: string[]
  occurredAt: string
  rawText: string
  contentHash: string
  externalRef: string
  attachments: CreateIngestedAttachmentInput[]
}

interface SourceRow {
  id: string
  kind: SourceKind
  title: string
  sender_or_author: string
  participants_json: string
  occurred_at: string
  raw_text: string
  content_hash: string
  external_ref: string
  status: SourceItemSummary['status']
  created_at: string
  updated_at: string
}

interface AttachmentRow {
  id: string
  source_id: string
  filename: string
  mime_type: string
  size_bytes: number
  sha256: string
  extracted_text: string
  storage_ref: string
  is_image: 0 | 1
  created_at: string
}

function toAttachmentSummary(row: AttachmentRow): SourceAttachmentSummary {
  return {
    id: row.id,
    sourceId: row.source_id,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    sha256: row.sha256,
    extractedText: row.extracted_text,
    storageRef: row.storage_ref,
    isImage: row.is_image === 1,
    createdAt: row.created_at,
  }
}

function loadAttachmentMap(db: Db, sourceId?: string): Map<string, SourceAttachmentSummary[]> {
  const rows = (
    sourceId
      ? db
          .prepare('SELECT * FROM source_attachment WHERE source_id = ? ORDER BY created_at ASC')
          .all(sourceId)
      : db.prepare('SELECT * FROM source_attachment ORDER BY created_at ASC').all()
  ) as AttachmentRow[]
  const map = new Map<string, SourceAttachmentSummary[]>()
  for (const row of rows) {
    const summary = toAttachmentSummary(row)
    const list = map.get(row.source_id)
    if (list) list.push(summary)
    else map.set(row.source_id, [summary])
  }
  return map
}

function toSummary(row: SourceRow, attachments: SourceAttachmentSummary[]): SourceItemSummary {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    senderOrAuthor: row.sender_or_author,
    participants: parseStringArray(row.participants_json),
    occurredAt: row.occurred_at,
    rawText: row.raw_text,
    contentHash: row.content_hash,
    externalRef: row.external_ref,
    status: row.status,
    attachments,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/**
 * Enregistre une source ingérée en local et détecte les doublons via `contentHash`.
 * Si un contenu identique est déjà en attente, retourne sa référence sans dupliquer l'entrée.
 */
export function createIngestedSource(
  db: Db,
  input: CreateIngestedSourceInput,
): { sourceId: string; duplicateOfId: string | null } {
  const existing = db
    .prepare(
      'SELECT id, status FROM source_item WHERE content_hash = ? ORDER BY created_at DESC LIMIT 1',
    )
    .get(input.contentHash) as { id: string; status: SourceRow['status'] } | undefined

  if (existing && existing.status === 'pending') {
    return { sourceId: existing.id, duplicateOfId: existing.id }
  }

  const id = uuidv7()
  const now = nowIso()

  db.transaction(() => {
    db.prepare(
      `INSERT INTO source_item (
        id, kind, title, sender_or_author, participants_json, occurred_at,
        raw_text, content_hash, external_ref, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    ).run(
      id,
      input.kind,
      input.title,
      input.senderOrAuthor,
      JSON.stringify(input.participants),
      input.occurredAt,
      input.rawText,
      input.contentHash,
      input.externalRef,
      now,
      now,
    )

    const insertAtt = db.prepare(
      `INSERT INTO source_attachment (
        id, source_id, filename, mime_type, size_bytes, sha256,
        extracted_text, storage_ref, is_image, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    for (const att of input.attachments) {
      insertAtt.run(
        uuidv7(),
        id,
        att.filename,
        att.mimeType,
        att.sizeBytes,
        att.sha256,
        att.extractedText,
        att.storageRef,
        att.isImage ? 1 : 0,
        now,
      )
    }

    // Structuration systématique (ADR-025) : la fiche locale existe dès l'import, sans IA.
    insertSourceExtract(db, id, buildLocalExtract(input, now))
  }).immediate()

  return { sourceId: id, duplicateOfId: existing ? existing.id : null }
}

export function listSources(
  db: Db,
  { status }: WorkspaceInputs['sourcesList'],
): WorkspaceResult<SourceItemSummary[]> {
  const rows = (
    status
      ? db
          .prepare(
            `SELECT * FROM source_item
             WHERE status = ?
             ORDER BY occurred_at DESC, created_at DESC`,
          )
          .all(status)
      : db
          .prepare(
            `SELECT * FROM source_item
             ORDER BY (status = 'pending') DESC, occurred_at DESC, created_at DESC`,
          )
          .all()
  ) as SourceRow[]
  const attachmentMap = loadAttachmentMap(db)
  return ok(rows.map((row) => toSummary(row, attachmentMap.get(row.id) ?? [])))
}

export function getSource(
  db: Db,
  { id }: WorkspaceInputs['sourceGet'],
): WorkspaceResult<SourceItemSummary> {
  const row = db.prepare('SELECT * FROM source_item WHERE id = ?').get(id) as SourceRow | undefined
  if (!row) return fail('not-found')
  const attachments = loadAttachmentMap(db, id).get(id) ?? []
  return ok(toSummary(row, attachments))
}

export function updateSourceStatus(
  db: Db,
  { id, status }: WorkspaceInputs['sourceUpdateStatus'],
): WorkspaceResult<null> {
  const info = db
    .prepare('UPDATE source_item SET status = ?, updated_at = ? WHERE id = ?')
    .run(status, nowIso(), id)
  return info.changes > 0 ? ok(null) : fail('not-found')
}

export function deleteSource(
  db: Db,
  { id }: WorkspaceInputs['sourceDelete'],
): WorkspaceResult<null> {
  const info = db.prepare('DELETE FROM source_item WHERE id = ?').run(id)
  return info.changes > 0 ? ok(null) : fail('not-found')
}

/**
 * Classement et découpage d'une source en un ou plusieurs sujets (événements, notes, tâches,
 * nouveau projet, clôture de tâches ouvertes) dans une unique transaction SQLite.
 * Sert au classement manuel (M4) comme à la validation des propositions IA (M5).
 */
export function commitSourceManual(
  db: Db,
  input: WorkspaceInputs['sourceCommitManual'],
): WorkspaceResult<{
  eventIds: string[]
  noteIds: string[]
  taskIds: string[]
  projectIds: string[]
  closedTaskIds: string[]
}> {
  const source = db
    .prepare('SELECT id, title, external_ref FROM source_item WHERE id = ?')
    .get(input.sourceId) as { id: string; title: string; external_ref: string } | undefined
  if (!source) return fail('not-found')

  const existingProjectIds = new Set<string>()
  const topicIds = new Set<string>()
  const closeIds = new Set<string>()

  for (const item of input.items) {
    if (item.newProject && item.projectId !== null) return fail('invalid-reference')
    const hasProject = item.projectId !== null || item.newProject !== undefined
    if (item.event && !hasProject) return fail('invalid-reference')
    if (item.projectId !== null) existingProjectIds.add(item.projectId)
    for (const id of item.event?.topicIds ?? []) topicIds.add(id)
    for (const id of item.note?.topicIds ?? []) topicIds.add(id)
    for (const task of item.tasks ?? []) {
      for (const id of task.topicIds ?? []) topicIds.add(id)
    }
    for (const id of item.closeTaskIds ?? []) closeIds.add(id)
  }

  for (const projectId of existingProjectIds) {
    if (!projectExists(db, projectId)) return fail('invalid-reference')
  }
  if (topicIds.size > 0 && !topicsExist(db, [...topicIds])) {
    return fail('invalid-reference')
  }
  if (closeIds.size > 0) {
    const placeholders = [...closeIds].map(() => '?').join(', ')
    const row = db
      .prepare(`SELECT count(*) AS total FROM task WHERE id IN (${placeholders})`)
      .get(...closeIds) as { total: number }
    if (row.total !== closeIds.size) return fail('invalid-reference')
  }

  const now = nowIso()
  const nextPosRow = db
    .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM task')
    .get() as { next_pos: number }
  let nextPos = nextPosRow.next_pos

  const eventIds: string[] = []
  const noteIds: string[] = []
  const taskIds: string[] = []
  const projectIds: string[] = []
  const closedTaskIds: string[] = []
  const sourceRef = source.external_ref || source.title.slice(0, 120)

  try {
    db.transaction(() => {
      const touchedProjects = new Set<string>()

      for (const item of input.items) {
        let projectId = item.projectId
        let createdEventId: string | null = null
        let createdNoteId: string | null = null

        if (item.newProject) {
          const countRow = db.prepare('SELECT count(*) AS total FROM project').get() as {
            total: number
          }
          const newId = uuidv7()
          db.prepare(
            `INSERT INTO project (
              id, name, code, aliases_json, description, status, color, created_at, updated_at
            ) VALUES (?, ?, '', ?, ?, 'active', ?, ?, ?)`,
          ).run(
            newId,
            item.newProject.name,
            JSON.stringify(item.newProject.aliases ?? []),
            item.newProject.description ?? '',
            PALETTE[countRow.total % PALETTE.length],
            now,
            now,
          )
          projectId = newId
          projectIds.push(newId)
        }

        if (item.event && projectId !== null) {
          const eventId = uuidv7()
          db.prepare(
            `INSERT INTO project_event (
              id, project_id, source_id, event_type, occurred_at, title, content,
              actors_json, source_ref, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            eventId,
            projectId,
            source.id,
            item.event.eventType,
            item.event.occurredAt,
            item.event.title,
            item.event.content ?? '',
            JSON.stringify(item.event.actors ?? []),
            sourceRef,
            now,
            now,
          )
          if (item.event.topicIds?.length) {
            replaceTopicLinks(db, 'project_event_transverse', eventId, item.event.topicIds)
          }
          createdEventId = eventId
          eventIds.push(eventId)
          touchedProjects.add(projectId)
        }

        if (item.note) {
          const noteId = uuidv7()
          db.prepare(
            `INSERT INTO note (
              id, project_id, title, body_markdown, meeting_date, participants_json,
              pinned, archived, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
          ).run(
            noteId,
            projectId,
            item.note.title,
            item.note.bodyMarkdown,
            item.note.meetingDate ?? null,
            JSON.stringify(item.note.participants ?? []),
            now,
            now,
          )
          if (item.note.topicIds?.length) {
            replaceTopicLinks(db, 'note_transverse', noteId, item.note.topicIds)
          }
          createdNoteId = noteId
          noteIds.push(noteId)
          if (projectId) touchedProjects.add(projectId)
        }

        for (const taskInput of item.tasks ?? []) {
          const taskId = uuidv7()
          db.prepare(
            `INSERT INTO task (
              id, project_id, source_note_id, source_event_id, closed_by_event_id,
              title, description, column_status, priority, importance, due_date, due_time,
              waiting_on, position, completed_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, NULL, ?, ?, 'todo', ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
          ).run(
            taskId,
            projectId,
            createdNoteId,
            createdEventId,
            taskInput.title,
            taskInput.description ?? '',
            taskInput.priority ?? 'medium',
            taskInput.importance ?? 2,
            taskInput.dueDate ?? null,
            taskInput.dueDate ? (taskInput.dueTime ?? null) : null,
            taskInput.waitingOn ?? '',
            nextPos++,
            now,
            now,
          )
          if (taskInput.topicIds?.length) {
            replaceTopicLinks(db, 'task_transverse', taskId, taskInput.topicIds)
          }
          taskIds.push(taskId)
          if (projectId) touchedProjects.add(projectId)
        }

        const closeStatement = db.prepare(
          `UPDATE task
           SET column_status = 'done', completed_at = ?, closed_by_event_id = ?, updated_at = ?
           WHERE id = ? AND column_status != 'done'`,
        )
        for (const closeId of item.closeTaskIds ?? []) {
          const info = closeStatement.run(now, createdEventId, now, closeId)
          if (info.changes > 0) closedTaskIds.push(closeId)
        }
      }

      const touchProject = db.prepare('UPDATE project SET updated_at = ? WHERE id = ?')
      for (const projectId of touchedProjects) {
        touchProject.run(now, projectId)
      }

      if (input.markProcessed ?? true) {
        db.prepare("UPDATE source_item SET status = 'processed', updated_at = ? WHERE id = ?").run(
          now,
          source.id,
        )
      }
      db.prepare('DELETE FROM source_analysis WHERE source_id = ?').run(source.id)
    }).immediate()

    return ok({ eventIds, noteIds, taskIds, projectIds, closedTaskIds })
  } catch (error) {
    return mapSqliteError(error)
  }
}
