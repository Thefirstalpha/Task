import { uuidv7 } from '@shared/uuid'
import type {
  EventType,
  ProjectEventSummary,
  ProjectTimelineEntry,
  SourceLinkedEvent,
  WorkspaceResult,
} from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import {
  fail,
  loadTopicMap,
  mapSqliteError,
  nowIso,
  ok,
  parseStringArray,
  projectExists,
  replaceTopicLinks,
  sourceExists,
  topicsExist,
} from './helpers'
import { listNotes } from './notes'
import { listTasks } from './tasks'

interface EventRow {
  id: string
  project_id: string
  source_id: string | null
  event_type: EventType
  occurred_at: string
  title: string
  content: string
  actors_json: string
  source_ref: string
  created_at: string
  updated_at: string
}

function toSummary(row: EventRow, topicIds: string[]): ProjectEventSummary {
  return {
    id: row.id,
    projectId: row.project_id,
    sourceId: row.source_id,
    eventType: row.event_type,
    occurredAt: row.occurred_at,
    title: row.title,
    content: row.content,
    actors: parseStringArray(row.actors_json),
    sourceRef: row.source_ref,
    topicIds,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function getProjectEvent(
  db: Db,
  { id }: WorkspaceInputs['projectEventGet'],
): WorkspaceResult<ProjectEventSummary> {
  const row = db.prepare('SELECT * FROM project_event WHERE id = ?').get(id) as EventRow | undefined
  if (!row) return fail('not-found')
  const topicIds = (
    db.prepare('SELECT topic_id FROM project_event_transverse WHERE event_id = ?').all(id) as {
      topic_id: string
    }[]
  ).map((link) => link.topic_id)
  return ok(toSummary(row, topicIds))
}

/** Événements d'historique créés à partir d'une source, tous projets confondus (plus ancien d'abord). */
export function listSourceEvents(
  db: Db,
  { sourceId }: WorkspaceInputs['sourceEventsList'],
): WorkspaceResult<SourceLinkedEvent[]> {
  const rows = db
    .prepare(
      `SELECT e.id, e.project_id, p.name AS project_name, e.event_type, e.occurred_at, e.title, e.content
       FROM project_event e INNER JOIN project p ON p.id = e.project_id
       WHERE e.source_id = ?
       ORDER BY e.created_at ASC`,
    )
    .all(sourceId) as Array<{
    id: string
    project_id: string
    project_name: string
    event_type: EventType
    occurred_at: string
    title: string
    content: string
  }>
  return ok(
    rows.map((row) => ({
      id: row.id,
      projectId: row.project_id,
      projectName: row.project_name,
      eventType: row.event_type,
      occurredAt: row.occurred_at,
      title: row.title,
      content: row.content,
    })),
  )
}

export function listProjectEvents(
  db: Db,
  { projectId, eventType, topicId }: WorkspaceInputs['projectEventsList'],
): WorkspaceResult<ProjectEventSummary[]> {
  const conditions = ['e.project_id = ?']
  const params: unknown[] = [projectId]
  let join = ''

  if (eventType !== undefined) {
    conditions.push('e.event_type = ?')
    params.push(eventType)
  }
  if (topicId !== undefined) {
    join = 'INNER JOIN project_event_transverse et ON et.event_id = e.id'
    conditions.push('et.topic_id = ?')
    params.push(topicId)
  }

  const rows = db
    .prepare(
      `SELECT e.* FROM project_event e ${join}
       WHERE ${conditions.join(' AND ')}
       ORDER BY e.occurred_at DESC, e.created_at DESC`,
    )
    .all(...params) as EventRow[]
  const topicMap = loadTopicMap(db, 'project_event_transverse')
  return ok(rows.map((row) => toSummary(row, topicMap.get(row.id) ?? [])))
}

export function createProjectEvent(
  db: Db,
  input: WorkspaceInputs['projectEventCreate'],
): WorkspaceResult<{ id: string }> {
  if (!projectExists(db, input.projectId)) return fail('invalid-reference')
  if (input.sourceId && !sourceExists(db, input.sourceId)) return fail('invalid-reference')
  if (input.topicIds && !topicsExist(db, input.topicIds)) return fail('invalid-reference')

  const id = uuidv7()
  const now = nowIso()
  try {
    db.transaction(() => {
      db.prepare(
        `INSERT INTO project_event (
          id, project_id, source_id, event_type, occurred_at, title, content, actors_json, source_ref, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        input.projectId,
        input.sourceId ?? null,
        input.eventType,
        input.occurredAt,
        input.title,
        input.content ?? '',
        JSON.stringify(input.actors ?? []),
        input.sourceRef ?? '',
        now,
        now,
      )
      if (input.topicIds?.length) {
        replaceTopicLinks(db, 'project_event_transverse', id, input.topicIds)
      }
      db.prepare('UPDATE project SET updated_at = ? WHERE id = ?').run(now, input.projectId)
    }).immediate()
    return ok({ id })
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function updateProjectEvent(
  db: Db,
  input: WorkspaceInputs['projectEventUpdate'],
): WorkspaceResult<null> {
  const existing = db.prepare('SELECT id FROM project_event WHERE id = ?').get(input.id)
  if (!existing) return fail('not-found')
  if (input.topicIds && !topicsExist(db, input.topicIds)) return fail('invalid-reference')

  const sets: string[] = ['updated_at = ?']
  const params: unknown[] = [nowIso()]
  if (input.eventType !== undefined) {
    sets.push('event_type = ?')
    params.push(input.eventType)
  }
  if (input.occurredAt !== undefined) {
    sets.push('occurred_at = ?')
    params.push(input.occurredAt)
  }
  if (input.title !== undefined) {
    sets.push('title = ?')
    params.push(input.title)
  }
  if (input.content !== undefined) {
    sets.push('content = ?')
    params.push(input.content)
  }
  if (input.actors !== undefined) {
    sets.push('actors_json = ?')
    params.push(JSON.stringify(input.actors))
  }
  if (input.sourceRef !== undefined) {
    sets.push('source_ref = ?')
    params.push(input.sourceRef)
  }
  params.push(input.id)

  try {
    db.transaction(() => {
      db.prepare(`UPDATE project_event SET ${sets.join(', ')} WHERE id = ?`).run(...params)
      if (input.topicIds !== undefined) {
        replaceTopicLinks(db, 'project_event_transverse', input.id, input.topicIds)
      }
    }).immediate()
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteProjectEvent(
  db: Db,
  { id }: WorkspaceInputs['projectEventDelete'],
): WorkspaceResult<null> {
  const info = db.prepare('DELETE FROM project_event WHERE id = ?').run(id)
  return info.changes > 0 ? ok(null) : fail('not-found')
}

/**
 * Construit la frise chronologique unifiée d'un projet (événements + notes + tâches terminées).
 */
export function getProjectTimeline(
  db: Db,
  { projectId, filterKind = 'all', eventType, topicId, query }: WorkspaceInputs['projectTimeline'],
): WorkspaceResult<ProjectTimelineEntry[]> {
  if (!projectExists(db, projectId)) return fail('not-found')
  const entries: ProjectTimelineEntry[] = []
  const needle = query?.trim().toLowerCase() ?? ''

  if (filterKind === 'all' || filterKind === 'event') {
    const eventsRes = listProjectEvents(db, { projectId, eventType, topicId })
    if (!eventsRes.ok) return fail(eventsRes.error)
    for (const event of eventsRes.value) {
      entries.push({ kind: 'event', id: `event:${event.id}`, date: event.occurredAt, event })
    }
  }

  if (filterKind === 'all' || filterKind === 'note') {
    const notesRes = listNotes(db, { projectId, topicId, includeArchived: false })
    if (!notesRes.ok) return fail(notesRes.error)
    for (const note of notesRes.value) {
      entries.push({
        kind: 'note',
        id: `note:${note.id}`,
        date: note.meetingDate ?? note.updatedAt.slice(0, 10),
        note,
      })
    }
  }

  if (filterKind === 'all' || filterKind === 'completed_task') {
    const tasksRes = listTasks(db, { projectId, topicId, status: 'done', includeDone: true })
    if (!tasksRes.ok) return fail(tasksRes.error)
    for (const task of tasksRes.value) {
      if (!task.completedAt) continue
      entries.push({
        kind: 'completed_task',
        id: `task:${task.id}`,
        date: task.completedAt.slice(0, 10),
        task,
      })
    }
  }

  const filtered = needle ? entries.filter((entry) => matchesSearch(entry, needle)) : entries

  filtered.sort((a, b) => {
    const byDate = b.date.localeCompare(a.date)
    if (byDate !== 0) return byDate
    return timelineCreatedAt(b).localeCompare(timelineCreatedAt(a))
  })
  return ok(filtered)
}

function timelineCreatedAt(entry: ProjectTimelineEntry): string {
  switch (entry.kind) {
    case 'event':
      return entry.event.createdAt
    case 'note':
      return entry.note.updatedAt
    case 'completed_task':
      return entry.task.completedAt ?? entry.task.updatedAt
  }
}

function matchesSearch(entry: ProjectTimelineEntry, needle: string): boolean {
  switch (entry.kind) {
    case 'event':
      return (
        entry.event.title.toLowerCase().includes(needle) ||
        entry.event.content.toLowerCase().includes(needle) ||
        entry.event.actors.some((actor) => actor.toLowerCase().includes(needle))
      )
    case 'note':
      return (
        entry.note.title.toLowerCase().includes(needle) ||
        entry.note.bodyMarkdown.toLowerCase().includes(needle) ||
        entry.note.participants.some((person) => person.toLowerCase().includes(needle))
      )
    case 'completed_task':
      return (
        entry.task.title.toLowerCase().includes(needle) ||
        entry.task.description.toLowerCase().includes(needle)
      )
  }
}
