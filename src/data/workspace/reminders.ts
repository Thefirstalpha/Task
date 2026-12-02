import type { TaskReminderState, WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { mapSqliteError, nowIso, ok } from './helpers'

interface ReminderRow {
  task_id: string
  last_notified_at: string
  last_kind: TaskReminderState['lastKind']
  last_due_key: string
}

export function listTaskReminderStates(db: Db): WorkspaceResult<TaskReminderState[]> {
  const rows = db
    .prepare('SELECT task_id, last_notified_at, last_kind, last_due_key FROM task_reminder')
    .all() as ReminderRow[]
  return ok(
    rows.map((row) => ({
      taskId: row.task_id,
      lastNotifiedAt: row.last_notified_at,
      lastKind: row.last_kind,
      lastDueKey: row.last_due_key,
    })),
  )
}

/** Enregistre les rappels réellement affichés (les tâches reportées ne sont pas notées). */
export function recordTaskReminders(
  db: Db,
  input: WorkspaceInputs['taskRemindersRecord'],
): WorkspaceResult<null> {
  if (input.items.length === 0) return ok(null)
  const now = nowIso()
  try {
    db.transaction(() => {
      const statement = db.prepare(
        `INSERT INTO task_reminder (task_id, last_notified_at, last_kind, last_due_key)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(task_id) DO UPDATE SET
           last_notified_at = excluded.last_notified_at,
           last_kind = excluded.last_kind,
           last_due_key = excluded.last_due_key`,
      )
      for (const item of input.items) {
        statement.run(item.taskId, now, item.kind, item.dueKey)
      }
    })()
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}
