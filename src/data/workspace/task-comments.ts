import { uuidv7 } from '@shared/uuid'
import type { TaskComment, TaskCommentKind, WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { fail, mapSqliteError, nowIso, ok } from './helpers'

interface TaskCommentRow {
  id: string
  task_id: string
  kind: TaskCommentKind
  body: string
  created_at: string
}

/** Commentaires datés d'une tâche, du plus récent au plus ancien (ADR-035). */
export function listTaskComments(
  db: Db,
  { taskId }: WorkspaceInputs['taskCommentsList'],
): WorkspaceResult<TaskComment[]> {
  const rows = db
    .prepare(
      `SELECT id, task_id, kind, body, created_at FROM task_comment
       WHERE task_id = ? ORDER BY created_at DESC, id DESC`,
    )
    .all(taskId) as TaskCommentRow[]
  return ok(
    rows.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      kind: row.kind,
      body: row.body,
      createdAt: row.created_at,
    })),
  )
}

export function addTaskComment(
  db: Db,
  { taskId, body }: WorkspaceInputs['taskCommentAdd'],
): WorkspaceResult<{ id: string }> {
  const taskExists = db.prepare('SELECT 1 FROM task WHERE id = ?').get(taskId)
  if (!taskExists) return fail('not-found')

  const id = uuidv7()
  const now = nowIso()
  try {
    db.transaction(() => {
      db.prepare(
        "INSERT INTO task_comment (id, task_id, kind, body, created_at) VALUES (?, ?, 'note', ?, ?)",
      ).run(id, taskId, body, now)
      db.prepare('UPDATE task SET updated_at = ? WHERE id = ?').run(now, taskId)
    }).immediate()
    return ok({ id })
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteTaskComment(
  db: Db,
  { id }: WorkspaceInputs['taskCommentDelete'],
): WorkspaceResult<null> {
  const row = db.prepare('SELECT task_id FROM task_comment WHERE id = ?').get(id) as
    { task_id: string } | undefined
  if (!row) return fail('not-found')

  const now = nowIso()
  db.transaction(() => {
    db.prepare('DELETE FROM task_comment WHERE id = ?').run(id)
    db.prepare('UPDATE task SET updated_at = ? WHERE id = ?').run(now, row.task_id)
  }).immediate()
  return ok(null)
}
