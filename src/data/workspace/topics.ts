import { uuidv7 } from '@shared/uuid'
import type {
  TransverseCrossView,
  TransverseTopicSummary,
  WorkspaceResult,
} from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { fail, mapSqliteError, nowIso, ok } from './helpers'
import { listProjectEvents } from './events'
import { listNotes } from './notes'
import { listProjects } from './projects'
import { listTasks } from './tasks'

interface TopicRow {
  id: string
  name: string
  description: string
  color: string
  archived: number
  created_at: string
  updated_at: string
  project_count: number
  task_count: number
  note_count: number
  event_count: number
}

const TOPIC_SELECT = `
  SELECT
    t.id, t.name, t.description, t.color, t.archived, t.created_at, t.updated_at,
    (SELECT count(*) FROM project_transverse pt WHERE pt.topic_id = t.id) AS project_count,
    (SELECT count(*) FROM task_transverse tt WHERE tt.topic_id = t.id) AS task_count,
    (SELECT count(*) FROM note_transverse nt WHERE nt.topic_id = t.id) AS note_count,
    (SELECT count(*) FROM project_event_transverse et WHERE et.topic_id = t.id) AS event_count
  FROM transverse_topic t
`

function toSummary(row: TopicRow): TransverseTopicSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    color: row.color,
    archived: row.archived === 1,
    projectCount: row.project_count,
    taskCount: row.task_count,
    noteCount: row.note_count,
    eventCount: row.event_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listTopics(
  db: Db,
  { includeArchived = false }: WorkspaceInputs['topicsList'],
): WorkspaceResult<TransverseTopicSummary[]> {
  const where = includeArchived ? '' : 'WHERE t.archived = 0'
  const rows = db.prepare(`${TOPIC_SELECT} ${where} ORDER BY t.name ASC`).all() as TopicRow[]
  return ok(rows.map(toSummary))
}

export function createTopic(
  db: Db,
  input: WorkspaceInputs['topicCreate'],
): WorkspaceResult<{ id: string }> {
  const id = uuidv7()
  const now = nowIso()
  try {
    db.prepare(
      `INSERT INTO transverse_topic (id, name, description, color, archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`,
    ).run(id, input.name, input.description ?? '', input.color, now, now)
    return ok({ id })
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function updateTopic(db: Db, input: WorkspaceInputs['topicUpdate']): WorkspaceResult<null> {
  const existing = db.prepare('SELECT id FROM transverse_topic WHERE id = ?').get(input.id)
  if (!existing) return fail('not-found')

  const sets: string[] = ['updated_at = ?']
  const params: unknown[] = [nowIso()]
  if (input.name !== undefined) {
    sets.push('name = ?')
    params.push(input.name)
  }
  if (input.description !== undefined) {
    sets.push('description = ?')
    params.push(input.description)
  }
  if (input.color !== undefined) {
    sets.push('color = ?')
    params.push(input.color)
  }
  if (input.archived !== undefined) {
    sets.push('archived = ?')
    params.push(input.archived ? 1 : 0)
  }
  params.push(input.id)

  try {
    db.prepare(`UPDATE transverse_topic SET ${sets.join(', ')} WHERE id = ?`).run(...params)
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteTopic(db: Db, { id }: WorkspaceInputs['topicDelete']): WorkspaceResult<null> {
  const info = db.prepare('DELETE FROM transverse_topic WHERE id = ?').run(id)
  return info.changes > 0 ? ok(null) : fail('not-found')
}

export function getTopicCrossView(
  db: Db,
  { topicId }: WorkspaceInputs['topicCrossView'],
): WorkspaceResult<TransverseCrossView> {
  const row = db.prepare(`${TOPIC_SELECT} WHERE t.id = ?`).get(topicId) as TopicRow | undefined
  if (!row) return fail('not-found')

  const allProjects = listProjects(db, { includeArchived: true })
  if (!allProjects.ok) return fail(allProjects.error)
  const projectMap = new Map(allProjects.value.map((project) => [project.id, project]))
  const projects = allProjects.value.filter((project) => project.topicIds.includes(topicId))

  const notesRes = listNotes(db, { topicId, includeArchived: false })
  if (!notesRes.ok) return fail(notesRes.error)

  const tasksRes = listTasks(db, { topicId, includeDone: true })
  if (!tasksRes.ok) return fail(tasksRes.error)

  const eventRows = db
    .prepare(
      `SELECT e.project_id
       FROM project_event e
       INNER JOIN project_event_transverse et ON et.event_id = e.id
       WHERE et.topic_id = ?`,
    )
    .all(topicId) as { project_id: string }[]
  const eventProjectIds = [...new Set(eventRows.map((item) => item.project_id))]
  const events: TransverseCrossView['events'] = []
  for (const projectId of eventProjectIds) {
    const project = projectMap.get(projectId)
    if (!project) continue
    const list = listProjectEvents(db, { projectId, topicId })
    if (list.ok) {
      for (const event of list.value) {
        events.push({ ...event, projectName: project.name, projectColor: project.color })
      }
    }
  }
  events.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))

  return ok({
    topic: toSummary(row),
    projects,
    events,
    notes: notesRes.value.map((note) => ({
      ...note,
      projectName: note.projectId ? (projectMap.get(note.projectId)?.name ?? null) : null,
    })),
    tasks: tasksRes.value.map((task) => ({
      ...task,
      projectName: task.projectId ? (projectMap.get(task.projectId)?.name ?? null) : null,
    })),
  })
}
