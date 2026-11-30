import { uuidv7 } from '@shared/uuid'
import type { NoteSummary, WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import {
  fail,
  loadTopicMap,
  loadTopicsFor,
  mapSqliteError,
  nowIso,
  ok,
  parseStringArray,
  projectExists,
  replaceTopicLinks,
  topicsExist,
} from './helpers'

interface NoteRow {
  id: string
  project_id: string | null
  title: string
  body_markdown: string
  meeting_date: string | null
  participants_json: string
  pinned: number
  archived: number
  created_at: string
  updated_at: string
}

function toSummary(row: NoteRow, topicIds: string[]): NoteSummary {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    bodyMarkdown: row.body_markdown,
    meetingDate: row.meeting_date,
    participants: parseStringArray(row.participants_json),
    pinned: row.pinned === 1,
    archived: row.archived === 1,
    topicIds,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listNotes(
  db: Db,
  { projectId, topicId, includeArchived = false }: WorkspaceInputs['notesList'],
): WorkspaceResult<NoteSummary[]> {
  const conditions: string[] = []
  const params: unknown[] = []

  if (!includeArchived) conditions.push('n.archived = 0')
  if (projectId === null) {
    conditions.push('n.project_id IS NULL')
  } else if (projectId !== undefined) {
    conditions.push('n.project_id = ?')
    params.push(projectId)
  }

  let join = ''
  if (topicId !== undefined) {
    join = 'INNER JOIN note_transverse nt ON nt.note_id = n.id'
    conditions.push('nt.topic_id = ?')
    params.push(topicId)
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const rows = db
    .prepare(
      `SELECT n.* FROM note n ${join} ${where}
       ORDER BY n.pinned DESC, COALESCE(n.meeting_date, substr(n.updated_at, 1, 10)) DESC, n.updated_at DESC`,
    )
    .all(...params) as NoteRow[]
  const topicMap = loadTopicMap(db, 'note_transverse')
  return ok(rows.map((row) => toSummary(row, topicMap.get(row.id) ?? [])))
}

export function getNote(db: Db, { id }: WorkspaceInputs['noteGet']): WorkspaceResult<NoteSummary> {
  const row = db.prepare('SELECT * FROM note WHERE id = ?').get(id) as NoteRow | undefined
  if (!row) return fail('not-found')
  return ok(toSummary(row, loadTopicsFor(db, 'note_transverse', id)))
}

export function createNote(
  db: Db,
  input: WorkspaceInputs['noteCreate'],
): WorkspaceResult<{ id: string }> {
  if (input.projectId && !projectExists(db, input.projectId)) return fail('invalid-reference')
  if (input.topicIds && !topicsExist(db, input.topicIds)) return fail('invalid-reference')

  const id = uuidv7()
  const now = nowIso()
  try {
    db.transaction(() => {
      db.prepare(
        `INSERT INTO note (
          id, project_id, title, body_markdown, meeting_date, participants_json,
          pinned, archived, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).run(
        id,
        input.projectId ?? null,
        input.title,
        input.bodyMarkdown ?? '',
        input.meetingDate ?? null,
        JSON.stringify(input.participants ?? []),
        input.pinned ? 1 : 0,
        now,
        now,
      )
      if (input.topicIds?.length) {
        replaceTopicLinks(db, 'note_transverse', id, input.topicIds)
      }
    }).immediate()
    return ok({ id })
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function updateNote(db: Db, input: WorkspaceInputs['noteUpdate']): WorkspaceResult<null> {
  const existing = db.prepare('SELECT id FROM note WHERE id = ?').get(input.id)
  if (!existing) return fail('not-found')
  if (input.projectId && !projectExists(db, input.projectId)) return fail('invalid-reference')
  if (input.topicIds && !topicsExist(db, input.topicIds)) return fail('invalid-reference')

  const sets: string[] = ['updated_at = ?']
  const params: unknown[] = [nowIso()]
  if (input.projectId !== undefined) {
    sets.push('project_id = ?')
    params.push(input.projectId)
  }
  if (input.title !== undefined) {
    sets.push('title = ?')
    params.push(input.title)
  }
  if (input.bodyMarkdown !== undefined) {
    sets.push('body_markdown = ?')
    params.push(input.bodyMarkdown)
  }
  if (input.meetingDate !== undefined) {
    sets.push('meeting_date = ?')
    params.push(input.meetingDate)
  }
  if (input.participants !== undefined) {
    sets.push('participants_json = ?')
    params.push(JSON.stringify(input.participants))
  }
  if (input.pinned !== undefined) {
    sets.push('pinned = ?')
    params.push(input.pinned ? 1 : 0)
  }
  if (input.archived !== undefined) {
    sets.push('archived = ?')
    params.push(input.archived ? 1 : 0)
  }
  params.push(input.id)

  try {
    db.transaction(() => {
      db.prepare(`UPDATE note SET ${sets.join(', ')} WHERE id = ?`).run(...params)
      if (input.topicIds !== undefined) {
        replaceTopicLinks(db, 'note_transverse', input.id, input.topicIds)
      }
    }).immediate()
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteNote(db: Db, { id }: WorkspaceInputs['noteDelete']): WorkspaceResult<null> {
  const info = db.prepare('DELETE FROM note WHERE id = ?').run(id)
  return info.changes > 0 ? ok(null) : fail('not-found')
}
