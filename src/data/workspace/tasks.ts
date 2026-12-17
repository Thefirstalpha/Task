import { uuidv7 } from '@shared/uuid'
import type {
  TaskChecklistItem,
  TaskColumnStatus,
  TaskPriority,
  TaskSummary,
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
  projectExists,
  replaceTopicLinks,
  topicsExist,
} from './helpers'

interface TaskRow {
  id: string
  project_id: string | null
  source_note_id: string | null
  source_event_id: string | null
  closed_by_event_id: string | null
  title: string
  description: string
  column_status: TaskColumnStatus
  priority: TaskPriority
  importance: 1 | 2 | 3
  due_date: string | null
  due_time: string | null
  waiting_on: string
  position: number
  completed_at: string | null
  created_at: string
  updated_at: string
}

interface ChecklistRow {
  id: string
  task_id: string
  label: string
  done: 0 | 1
  position: number
}

function loadChecklistMap(db: Db): Map<string, TaskChecklistItem[]> {
  const rows = db
    .prepare(
      'SELECT id, task_id, label, done, position FROM task_checklist_item ORDER BY position ASC, id ASC',
    )
    .all() as ChecklistRow[]
  const map = new Map<string, TaskChecklistItem[]>()
  for (const row of rows) {
    const item: TaskChecklistItem = {
      id: row.id,
      taskId: row.task_id,
      label: row.label,
      done: row.done === 1,
      position: row.position,
    }
    const list = map.get(row.task_id)
    if (list) list.push(item)
    else map.set(row.task_id, [item])
  }
  return map
}

function toSummary(row: TaskRow, topicIds: string[], checklist: TaskChecklistItem[]): TaskSummary {
  return {
    id: row.id,
    projectId: row.project_id,
    sourceNoteId: row.source_note_id,
    sourceEventId: row.source_event_id,
    closedByEventId: row.closed_by_event_id,
    title: row.title,
    description: row.description,
    columnStatus: row.column_status,
    priority: row.priority,
    importance: row.importance,
    dueDate: row.due_date,
    dueTime: row.due_time,
    waitingOn: row.waiting_on,
    position: row.position,
    completedAt: row.completed_at,
    topicIds,
    checklist,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listTasks(
  db: Db,
  { projectId, topicId, status, includeDone = true }: WorkspaceInputs['tasksList'],
): WorkspaceResult<TaskSummary[]> {
  const conditions: string[] = []
  const params: unknown[] = []

  if (projectId === null) {
    conditions.push('t.project_id IS NULL')
  } else if (projectId !== undefined) {
    conditions.push('t.project_id = ?')
    params.push(projectId)
  }

  if (status !== undefined) {
    conditions.push('t.column_status = ?')
    params.push(status)
  } else if (!includeDone) {
    conditions.push("t.column_status != 'done'")
  }

  let join = ''
  if (topicId !== undefined) {
    join = 'INNER JOIN task_transverse tt ON tt.task_id = t.id'
    conditions.push('tt.topic_id = ?')
    params.push(topicId)
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const rows = db
    .prepare(
      `SELECT t.* FROM task t ${join} ${where}
       ORDER BY (t.column_status = 'done') ASC,
                CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END ASC,
                t.position ASC,
                t.created_at DESC`,
    )
    .all(...params) as TaskRow[]
  const topicMap = loadTopicMap(db, 'task_transverse')
  const checklistMap = loadChecklistMap(db)
  return ok(
    rows.map((row) => toSummary(row, topicMap.get(row.id) ?? [], checklistMap.get(row.id) ?? [])),
  )
}

export function createTask(
  db: Db,
  input: WorkspaceInputs['taskCreate'],
): WorkspaceResult<{ id: string }> {
  if (input.projectId && !projectExists(db, input.projectId)) return fail('invalid-reference')
  if (input.topicIds && !topicsExist(db, input.topicIds)) return fail('invalid-reference')

  const id = uuidv7()
  const now = nowIso()
  const status = input.columnStatus ?? 'todo'
  const completedAt = status === 'done' ? now : null
  const nextPosRow = db
    .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM task')
    .get() as { next_pos: number }

  try {
    db.transaction(() => {
      db.prepare(
        `INSERT INTO task (
          id, project_id, source_note_id, source_event_id, closed_by_event_id,
          title, description, column_status, priority, importance, due_date, due_time,
          waiting_on, position, completed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        input.projectId ?? null,
        input.sourceNoteId ?? null,
        input.sourceEventId ?? null,
        input.title,
        input.description ?? '',
        status,
        input.priority ?? 'medium',
        input.importance ?? 2,
        input.dueDate ?? null,
        input.dueDate ? (input.dueTime ?? null) : null,
        input.waitingOn ?? '',
        nextPosRow.next_pos,
        completedAt,
        now,
        now,
      )
      if (input.topicIds?.length) {
        replaceTopicLinks(db, 'task_transverse', id, input.topicIds)
      }
    }).immediate()
    return ok({ id })
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function updateTask(db: Db, input: WorkspaceInputs['taskUpdate']): WorkspaceResult<null> {
  const existing = db
    .prepare('SELECT column_status, completed_at, due_date FROM task WHERE id = ?')
    .get(input.id) as
    | { column_status: TaskColumnStatus; completed_at: string | null; due_date: string | null }
    | undefined
  if (!existing) return fail('not-found')
  if (input.projectId && !projectExists(db, input.projectId)) return fail('invalid-reference')
  if (input.topicIds && !topicsExist(db, input.topicIds)) return fail('invalid-reference')
  if (input.dueTime) {
    const effectiveDate = input.dueDate !== undefined ? input.dueDate : existing.due_date
    if (!effectiveDate) return fail('invalid-reference')
  }
  // Un motif de fermeture n'a de sens que si cette mise à jour ferme la tâche (ADR-035).
  const closingComment = input.closingComment ?? ''
  const closes = input.columnStatus === 'done' && existing.column_status !== 'done'
  if (closingComment !== '' && !closes) return fail('invalid-reference')

  const now = nowIso()
  const sets: string[] = ['updated_at = ?']
  const params: unknown[] = [now]

  if (input.projectId !== undefined) {
    sets.push('project_id = ?')
    params.push(input.projectId)
  }
  if (input.title !== undefined) {
    sets.push('title = ?')
    params.push(input.title)
  }
  if (input.description !== undefined) {
    sets.push('description = ?')
    params.push(input.description)
  }
  if (input.columnStatus !== undefined) {
    sets.push('column_status = ?')
    params.push(input.columnStatus)
    if (input.columnStatus === 'done' && existing.column_status !== 'done') {
      sets.push('completed_at = ?')
      params.push(now)
    } else if (input.columnStatus !== 'done' && existing.completed_at !== null) {
      sets.push('completed_at = NULL')
    }
  }
  if (input.priority !== undefined) {
    sets.push('priority = ?')
    params.push(input.priority)
  }
  if (input.importance !== undefined) {
    sets.push('importance = ?')
    params.push(input.importance)
  }
  if (input.dueDate !== undefined) {
    sets.push('due_date = ?')
    params.push(input.dueDate)
    // Effacer la date efface l'heure ; sans nouvelle heure explicite, l'heure existante n'a plus de sens.
    if (input.dueDate === null && input.dueTime === undefined) {
      sets.push('due_time = NULL')
    }
  }
  if (input.dueTime !== undefined) {
    sets.push('due_time = ?')
    params.push(input.dueTime)
  }
  if (input.waitingOn !== undefined) {
    sets.push('waiting_on = ?')
    params.push(input.waitingOn)
  }
  if (input.position !== undefined) {
    sets.push('position = ?')
    params.push(input.position)
  }
  params.push(input.id)

  try {
    db.transaction(() => {
      db.prepare(`UPDATE task SET ${sets.join(', ')} WHERE id = ?`).run(...params)
      if (closingComment !== '') {
        db.prepare(
          "INSERT INTO task_comment (id, task_id, kind, body, created_at) VALUES (?, ?, 'closing', ?, ?)",
        ).run(uuidv7(), input.id, closingComment, now)
      }
      if (input.topicIds !== undefined) {
        replaceTopicLinks(db, 'task_transverse', input.id, input.topicIds)
      }
    }).immediate()
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteTask(db: Db, { id }: WorkspaceInputs['taskDelete']): WorkspaceResult<null> {
  const info = db.prepare('DELETE FROM task WHERE id = ?').run(id)
  return info.changes > 0 ? ok(null) : fail('not-found')
}

export function addChecklistItem(
  db: Db,
  { taskId, label }: WorkspaceInputs['taskChecklistAdd'],
): WorkspaceResult<{ id: string }> {
  const taskExists = db.prepare('SELECT 1 FROM task WHERE id = ?').get(taskId)
  if (!taskExists) return fail('not-found')

  const nextPosRow = db
    .prepare(
      'SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM task_checklist_item WHERE task_id = ?',
    )
    .get(taskId) as { next_pos: number }

  const id = uuidv7()
  const now = nowIso()
  try {
    db.transaction(() => {
      db.prepare(
        'INSERT INTO task_checklist_item (id, task_id, label, done, position) VALUES (?, ?, ?, 0, ?)',
      ).run(id, taskId, label, nextPosRow.next_pos)
      db.prepare('UPDATE task SET updated_at = ? WHERE id = ?').run(now, taskId)
    }).immediate()
    return ok({ id })
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function toggleChecklistItem(
  db: Db,
  { id, done }: WorkspaceInputs['taskChecklistToggle'],
): WorkspaceResult<null> {
  const row = db.prepare('SELECT task_id FROM task_checklist_item WHERE id = ?').get(id) as
    { task_id: string } | undefined
  if (!row) return fail('not-found')

  const now = nowIso()
  db.transaction(() => {
    db.prepare('UPDATE task_checklist_item SET done = ? WHERE id = ?').run(done ? 1 : 0, id)
    db.prepare('UPDATE task SET updated_at = ? WHERE id = ?').run(now, row.task_id)
  }).immediate()
  return ok(null)
}

export function deleteChecklistItem(
  db: Db,
  { id }: WorkspaceInputs['taskChecklistDelete'],
): WorkspaceResult<null> {
  const row = db.prepare('SELECT task_id FROM task_checklist_item WHERE id = ?').get(id) as
    { task_id: string } | undefined
  if (!row) return fail('not-found')

  const now = nowIso()
  db.transaction(() => {
    db.prepare('DELETE FROM task_checklist_item WHERE id = ?').run(id)
    db.prepare('UPDATE task SET updated_at = ? WHERE id = ?').run(now, row.task_id)
  }).immediate()
  return ok(null)
}
