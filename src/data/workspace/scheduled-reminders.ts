import {
  alignToRepeat,
  nextOccurrence,
  type ReminderOrigin,
  type ReminderRepeat,
  type ScheduledReminder,
} from '@shared/scheduled-reminders'
import { uuidv7 } from '@shared/uuid'
import type { WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { fail, mapSqliteError, nowIso, ok, projectExists } from './helpers'

interface ReminderRow {
  id: string
  title: string
  message: string
  task_id: string | null
  task_title: string | null
  project_id: string | null
  project_name: string | null
  next_at: string
  repeat_kind: ReminderRepeat
  interval_minutes: number | null
  until_at: string | null
  active: number
  last_fired_at: string | null
  origin: ReminderOrigin
  created_at: string
  updated_at: string
}

const SELECT = `SELECT r.*, t.title AS task_title, p.name AS project_name
  FROM scheduled_reminder r
  LEFT JOIN task t ON t.id = r.task_id
  LEFT JOIN project p ON p.id = r.project_id`

function toReminder(row: ReminderRow): ScheduledReminder {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    taskId: row.task_id,
    taskTitle: row.task_title,
    projectId: row.project_id,
    projectName: row.project_name,
    nextAt: row.next_at,
    repeat: row.repeat_kind,
    intervalMinutes: row.interval_minutes,
    untilAt: row.until_at,
    active: row.active === 1,
    lastFiredAt: row.last_fired_at,
    origin: row.origin,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/** Rappels actifs d'abord, par prochaine occurrence. */
export function listScheduledReminders(
  db: Db,
  { includeInactive }: WorkspaceInputs['scheduledRemindersList'],
): WorkspaceResult<ScheduledReminder[]> {
  const rows = db
    .prepare(
      `${SELECT} ${includeInactive ? '' : 'WHERE r.active = 1'}
       ORDER BY r.active DESC, r.next_at ASC`,
    )
    .all() as ReminderRow[]
  return ok(rows.map(toReminder))
}

export interface NewReminderInput {
  title: string
  message: string
  taskId: string | null
  projectId: string | null
  at: string
  repeat: ReminderRepeat
  intervalMinutes: number | null
  untilAt: string | null
  origin: ReminderOrigin
}

/** Insère un rappel (sans contrôle des références : à faire par l'appelant). */
export function insertScheduledReminder(db: Db, input: NewReminderInput, now: string): string {
  const id = uuidv7()
  db.prepare(
    `INSERT INTO scheduled_reminder (
      id, title, message, task_id, project_id, next_at, repeat_kind, interval_minutes,
      until_at, active, last_fired_at, origin, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?, ?)`,
  ).run(
    id,
    input.title,
    input.message,
    input.taskId,
    input.projectId,
    alignToRepeat(input.at, input.repeat),
    input.repeat,
    input.repeat === 'interval' ? input.intervalMinutes : null,
    input.repeat === 'none' ? null : input.untilAt,
    input.origin,
    now,
    now,
  )
  return id
}

function referencesExist(db: Db, taskId: string | null, projectId: string | null): boolean {
  if (taskId && !db.prepare('SELECT 1 FROM task WHERE id = ?').get(taskId)) return false
  if (projectId && !projectExists(db, projectId)) return false
  return true
}

export function createScheduledReminder(
  db: Db,
  input: WorkspaceInputs['scheduledReminderCreate'],
): WorkspaceResult<{ id: string }> {
  const taskId = input.taskId ?? null
  const projectId = input.projectId ?? null
  if (!referencesExist(db, taskId, projectId)) return fail('invalid-reference')
  try {
    const id = insertScheduledReminder(
      db,
      {
        title: input.title,
        message: input.message ?? '',
        taskId,
        projectId,
        at: input.at,
        repeat: input.repeat,
        intervalMinutes: input.intervalMinutes ?? null,
        untilAt: input.untilAt ?? null,
        origin: 'user',
      },
      nowIso(),
    )
    return ok({ id })
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function updateScheduledReminder(
  db: Db,
  input: WorkspaceInputs['scheduledReminderUpdate'],
): WorkspaceResult<null> {
  const row = db.prepare('SELECT * FROM scheduled_reminder WHERE id = ?').get(input.id) as
    ReminderRow | undefined
  if (!row) return fail('not-found')
  const repeat = input.repeat ?? row.repeat_kind
  const nextAt = input.at ? alignToRepeat(input.at, repeat) : row.next_at
  try {
    db.prepare(
      `UPDATE scheduled_reminder SET
        title = ?, message = ?, next_at = ?, repeat_kind = ?, interval_minutes = ?, until_at = ?,
        active = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      input.title ?? row.title,
      input.message ?? row.message,
      nextAt,
      repeat,
      repeat === 'interval' ? (input.intervalMinutes ?? row.interval_minutes) : null,
      repeat === 'none' ? null : input.untilAt !== undefined ? input.untilAt : row.until_at,
      input.active === undefined ? row.active : input.active ? 1 : 0,
      nowIso(),
      input.id,
    )
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteScheduledReminder(
  db: Db,
  { id }: WorkspaceInputs['scheduledReminderDelete'],
): WorkspaceResult<null> {
  const info = db.prepare('DELETE FROM scheduled_reminder WHERE id = ?').run(id)
  return info.changes > 0 ? ok(null) : fail('not-found')
}

/**
 * Marque des rappels comme affichés : une répétition passe à l'occurrence suivante après `now`,
 * un rappel unique (ou en fin de série) est désactivé et conservé pour l'historique.
 */
export function fireScheduledReminders(
  db: Db,
  { ids, now }: WorkspaceInputs['scheduledRemindersFire'],
): WorkspaceResult<{ advanced: number; finished: number }> {
  const select = db.prepare('SELECT * FROM scheduled_reminder WHERE id = ? AND active = 1')
  const advance = db.prepare(
    'UPDATE scheduled_reminder SET next_at = ?, last_fired_at = ?, updated_at = ? WHERE id = ?',
  )
  const finish = db.prepare(
    'UPDATE scheduled_reminder SET active = 0, last_fired_at = ?, updated_at = ? WHERE id = ?',
  )
  let advanced = 0
  let finished = 0
  const stamp = nowIso()
  db.transaction(() => {
    for (const id of ids) {
      const row = select.get(id) as ReminderRow | undefined
      if (!row) continue
      const next = nextOccurrence(
        row.next_at,
        row.repeat_kind,
        row.interval_minutes,
        now,
        row.until_at,
      )
      if (next) {
        advance.run(next, stamp, stamp, id)
        advanced++
      } else {
        finish.run(stamp, stamp, id)
        finished++
      }
    }
  }).immediate()
  return ok({ advanced, finished })
}
