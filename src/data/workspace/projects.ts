import { uuidv7 } from '@shared/uuid'
import type { ProjectStatus, ProjectSummary, WorkspaceResult } from '@shared/workspace/model'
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
  replaceTopicLinks,
  topicsExist,
} from './helpers'

interface ProjectRow {
  id: string
  name: string
  code: string
  aliases_json: string
  description: string
  status: ProjectStatus
  color: string
  created_at: string
  updated_at: string
  open_task_count: number
  note_count: number
  event_count: number
}

const PROJECT_SELECT = `
  SELECT
    p.id, p.name, p.code, p.aliases_json, p.description, p.status, p.color,
    p.created_at, p.updated_at,
    (SELECT count(*) FROM task t WHERE t.project_id = p.id AND t.column_status != 'done') AS open_task_count,
    (SELECT count(*) FROM note n WHERE n.project_id = p.id AND n.archived = 0) AS note_count,
    (SELECT count(*) FROM project_event e WHERE e.project_id = p.id) AS event_count
  FROM project p
`

function toSummary(row: ProjectRow, topicIds: string[]): ProjectSummary {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    aliases: parseStringArray(row.aliases_json),
    description: row.description,
    status: row.status,
    color: row.color,
    topicIds,
    openTaskCount: row.open_task_count,
    noteCount: row.note_count,
    eventCount: row.event_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listProjects(
  db: Db,
  { includeArchived = false }: WorkspaceInputs['projectsList'],
): WorkspaceResult<ProjectSummary[]> {
  const where = includeArchived ? '' : "WHERE p.status != 'archived'"
  const rows = db
    .prepare(`${PROJECT_SELECT} ${where} ORDER BY p.updated_at DESC, p.name ASC`)
    .all() as ProjectRow[]
  const topicMap = loadTopicMap(db, 'project_transverse')
  return ok(rows.map((row) => toSummary(row, topicMap.get(row.id) ?? [])))
}

export function getProject(
  db: Db,
  { id }: WorkspaceInputs['projectGet'],
): WorkspaceResult<ProjectSummary> {
  const row = db.prepare(`${PROJECT_SELECT} WHERE p.id = ?`).get(id) as ProjectRow | undefined
  if (!row) return fail('not-found')
  return ok(toSummary(row, loadTopicsFor(db, 'project_transverse', id)))
}

export function createProject(
  db: Db,
  input: WorkspaceInputs['projectCreate'],
): WorkspaceResult<{ id: string }> {
  if (input.topicIds && !topicsExist(db, input.topicIds)) return fail('invalid-reference')
  const id = uuidv7()
  const now = nowIso()
  try {
    db.transaction(() => {
      db.prepare(
        `INSERT INTO project (id, name, code, aliases_json, description, status, color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        input.name,
        input.code ?? '',
        JSON.stringify(input.aliases ?? []),
        input.description ?? '',
        input.status ?? 'active',
        input.color,
        now,
        now,
      )
      if (input.topicIds?.length) {
        replaceTopicLinks(db, 'project_transverse', id, input.topicIds)
      }
    }).immediate()
    return ok({ id })
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function updateProject(
  db: Db,
  input: WorkspaceInputs['projectUpdate'],
): WorkspaceResult<null> {
  const existing = db.prepare('SELECT id FROM project WHERE id = ?').get(input.id)
  if (!existing) return fail('not-found')
  if (input.topicIds && !topicsExist(db, input.topicIds)) return fail('invalid-reference')

  const sets: string[] = ['updated_at = ?']
  const params: unknown[] = [nowIso()]
  if (input.name !== undefined) {
    sets.push('name = ?')
    params.push(input.name)
  }
  if (input.code !== undefined) {
    sets.push('code = ?')
    params.push(input.code)
  }
  if (input.aliases !== undefined) {
    sets.push('aliases_json = ?')
    params.push(JSON.stringify(input.aliases))
  }
  if (input.description !== undefined) {
    sets.push('description = ?')
    params.push(input.description)
  }
  if (input.status !== undefined) {
    sets.push('status = ?')
    params.push(input.status)
  }
  if (input.color !== undefined) {
    sets.push('color = ?')
    params.push(input.color)
  }
  params.push(input.id)

  try {
    db.transaction(() => {
      db.prepare(`UPDATE project SET ${sets.join(', ')} WHERE id = ?`).run(...params)
      if (input.topicIds !== undefined) {
        replaceTopicLinks(db, 'project_transverse', input.id, input.topicIds)
      }
    }).immediate()
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteProject(
  db: Db,
  { id }: WorkspaceInputs['projectDelete'],
): WorkspaceResult<null> {
  const info = db.prepare('DELETE FROM project WHERE id = ?').run(id)
  return info.changes > 0 ? ok(null) : fail('not-found')
}
