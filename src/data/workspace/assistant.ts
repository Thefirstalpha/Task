import type { DailyBriefingListItem, DailyBriefingSummary } from '@shared/ai/model'
import { todayIsoDate } from '@shared/dates'
import { uuidv7 } from '@shared/uuid'
import type { WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { fail, mapSqliteError, nowIso, ok, parseStringArray, projectExists } from './helpers'
import { entityExists, upsertProperty } from './properties'
import { insertScheduledReminder } from './scheduled-reminders'

interface BriefingRow {
  id: string
  briefing_date: string
  summary_markdown: string
  highlighted_task_ids_json: string
  model: string
  generated_at: string
}

function toBriefingSummary(row: BriefingRow): DailyBriefingSummary {
  return {
    id: row.id,
    briefingDate: row.briefing_date,
    summaryMarkdown: row.summary_markdown,
    highlightedTaskIds: parseStringArray(row.highlighted_task_ids_json),
    model: row.model,
    generatedAt: row.generated_at,
  }
}

export function getDailyBriefing(
  db: Db,
  { date }: WorkspaceInputs['briefingGet'],
): WorkspaceResult<DailyBriefingSummary | null> {
  const targetDate = date ?? todayIsoDate()
  const row = db.prepare('SELECT * FROM daily_briefing WHERE briefing_date = ?').get(targetDate) as
    BriefingRow | undefined
  return ok(row ? toBriefingSummary(row) : null)
}

/** Briefings conservés, du plus récent au plus ancien (sans le contenu). */
export function listDailyBriefings(
  db: Db,
  { limit }: WorkspaceInputs['briefingsList'],
): WorkspaceResult<DailyBriefingListItem[]> {
  const rows = db
    .prepare(
      `SELECT id, briefing_date, model, generated_at FROM daily_briefing
       ORDER BY briefing_date DESC LIMIT ?`,
    )
    .all(limit ?? 90) as Pick<BriefingRow, 'id' | 'briefing_date' | 'model' | 'generated_at'>[]
  return ok(
    rows.map((row) => ({
      id: row.id,
      briefingDate: row.briefing_date,
      model: row.model,
      generatedAt: row.generated_at,
    })),
  )
}

export function saveDailyBriefing(
  db: Db,
  input: WorkspaceInputs['briefingSave'],
): WorkspaceResult<DailyBriefingSummary> {
  const id = uuidv7()
  const now = nowIso()
  db.prepare(
    `INSERT INTO daily_briefing (
      id, briefing_date, summary_markdown, highlighted_task_ids_json, model, generated_at
    ) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(briefing_date) DO UPDATE SET
      summary_markdown = excluded.summary_markdown,
      highlighted_task_ids_json = excluded.highlighted_task_ids_json,
      model = excluded.model,
      generated_at = excluded.generated_at`,
  ).run(
    id,
    input.briefingDate,
    input.summaryMarkdown,
    JSON.stringify(input.highlightedTaskIds),
    input.model,
    now,
  )

  const saved = db
    .prepare('SELECT * FROM daily_briefing WHERE briefing_date = ?')
    .get(input.briefingDate) as BriefingRow
  return ok(toBriefingSummary(saved))
}

/**
 * Applique en une transaction atomique un plan d'actions validé par l'utilisateur
 * depuis la bulle IA (événements projet, clôture et création de tâches, notes).
 */
export function applyAiChatOperations(
  db: Db,
  { operations }: WorkspaceInputs['aiChatApply'],
): WorkspaceResult<{
  eventIds: string[]
  noteIds: string[]
  createdTaskIds: string[]
  completedTaskIds: string[]
  createdDocPageIds: string[]
  updatedDocPageIds: string[]
  updatedTaskIds: string[]
  createdReminderIds: string[]
  deletedReminderIds: string[]
  propertyIds: string[]
}> {
  for (const op of operations) {
    if (op.kind === 'add_project_event' && !projectExists(db, op.projectId)) {
      return fail('invalid-reference')
    }
    if ((op.kind === 'create_task' || op.kind === 'create_note') && op.projectId) {
      if (!projectExists(db, op.projectId)) return fail('invalid-reference')
    }
    if (op.kind === 'create_doc_page') {
      if (!projectExists(db, op.projectId)) return fail('invalid-reference')
      if (op.parentId) {
        const parentExists = db
          .prepare('SELECT 1 FROM project_doc_page WHERE id = ? AND project_id = ?')
          .get(op.parentId, op.projectId)
        if (!parentExists) return fail('invalid-reference')
      }
    }
    if (op.kind === 'update_doc_page') {
      const exists = db.prepare('SELECT 1 FROM project_doc_page WHERE id = ?').get(op.pageId)
      if (!exists) return fail('invalid-reference')
    }
    if (op.kind === 'complete_task' || op.kind === 'update_task') {
      const exists = db.prepare('SELECT 1 FROM task WHERE id = ?').get(op.taskId)
      if (!exists) return fail('invalid-reference')
    }
    if (op.kind === 'create_reminder') {
      if (op.taskId && !db.prepare('SELECT 1 FROM task WHERE id = ?').get(op.taskId)) {
        return fail('invalid-reference')
      }
      if (op.projectId && !projectExists(db, op.projectId)) return fail('invalid-reference')
    }
    if (op.kind === 'set_property' && !entityExists(db, op.entityKind, op.entityId)) {
      return fail('invalid-reference')
    }
    if (op.kind === 'delete_reminder') {
      const exists = db.prepare('SELECT 1 FROM scheduled_reminder WHERE id = ?').get(op.reminderId)
      if (!exists) return fail('invalid-reference')
    }
  }

  const now = nowIso()
  const nextPosRow = db
    .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM task')
    .get() as { next_pos: number }
  let nextPos = nextPosRow.next_pos

  const eventIds: string[] = []
  const noteIds: string[] = []
  const createdTaskIds: string[] = []
  const completedTaskIds: string[] = []
  const createdDocPageIds: string[] = []
  const updatedDocPageIds: string[] = []
  const updatedTaskIds: string[] = []
  const createdReminderIds: string[] = []
  const deletedReminderIds: string[] = []
  const propertyIds: string[] = []

  try {
    db.transaction(() => {
      const createdEventByProject = new Map<string, string>()
      const touchedProjects = new Set<string>()

      for (const op of operations) {
        if (op.kind === 'add_project_event') {
          const eventId = uuidv7()
          db.prepare(
            `INSERT INTO project_event (
              id, project_id, source_id, event_type, occurred_at, title, content,
              actors_json, source_ref, created_at, updated_at
            ) VALUES (?, ?, NULL, ?, ?, ?, ?, '[]', 'assistant-ia', ?, ?)`,
          ).run(eventId, op.projectId, op.eventType, op.occurredAt, op.title, op.content, now, now)
          eventIds.push(eventId)
          createdEventByProject.set(op.projectId, eventId)
          touchedProjects.add(op.projectId)
        } else if (op.kind === 'create_note') {
          const noteId = uuidv7()
          db.prepare(
            `INSERT INTO note (
              id, project_id, title, body_markdown, meeting_date, participants_json,
              pinned, archived, created_at, updated_at
            ) VALUES (?, ?, ?, ?, NULL, '[]', 0, 0, ?, ?)`,
          ).run(noteId, op.projectId, op.title, op.bodyMarkdown, now, now)
          noteIds.push(noteId)
          if (op.projectId) touchedProjects.add(op.projectId)
        } else if (op.kind === 'create_task') {
          const taskId = uuidv7()
          db.prepare(
            `INSERT INTO task (
              id, project_id, source_note_id, source_event_id, closed_by_event_id,
              title, description, column_status, priority, importance, due_date,
              due_time, waiting_on, position, completed_at, created_at, updated_at
            ) VALUES (?, ?, NULL, NULL, NULL, ?, ?, 'todo', ?, 2, ?, ?, '', ?, NULL, ?, ?)`,
          ).run(
            taskId,
            op.projectId,
            op.title,
            op.description,
            op.priority,
            op.dueDate,
            op.dueDate ? (op.dueTime ?? null) : null,
            nextPos++,
            now,
            now,
          )
          createdTaskIds.push(taskId)
          if (op.projectId) touchedProjects.add(op.projectId)
        } else if (op.kind === 'create_doc_page') {
          const pageId = uuidv7()
          const maxPosRow = db
            .prepare(
              'SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM project_doc_page WHERE project_id = ?',
            )
            .get(op.projectId) as { next_pos: number }
          db.prepare(
            `INSERT INTO project_doc_page (
              id, project_id, parent_id, title, body_markdown, position, ai_suggested, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          ).run(
            pageId,
            op.projectId,
            op.parentId,
            op.title,
            op.bodyMarkdown,
            maxPosRow.next_pos,
            now,
            now,
          )
          createdDocPageIds.push(pageId)
          touchedProjects.add(op.projectId)
        } else if (op.kind === 'update_doc_page') {
          const row = db
            .prepare('SELECT project_id FROM project_doc_page WHERE id = ?')
            .get(op.pageId) as { project_id: string } | undefined
          db.prepare(
            `UPDATE project_doc_page
             SET title = ?, body_markdown = ?, ai_suggested = 1, updated_at = ?
             WHERE id = ?`,
          ).run(op.title, op.bodyMarkdown, now, op.pageId)
          updatedDocPageIds.push(op.pageId)
          if (row?.project_id) touchedProjects.add(row.project_id)
        } else if (op.kind === 'update_task') {
          const sets: string[] = []
          const params: unknown[] = []
          const set = (column: string, value: unknown) => {
            sets.push(`${column} = ?`)
            params.push(value)
          }
          if (op.title !== undefined) set('title', op.title)
          if (op.description !== undefined) set('description', op.description)
          if (op.priority !== undefined) set('priority', op.priority)
          if (op.columnStatus !== undefined) set('column_status', op.columnStatus)
          if (op.dueDate !== undefined) {
            // Effacer la date efface l'heure ; une heure n'accompagne qu'une date (ADR-020).
            set('due_date', op.dueDate)
            set('due_time', op.dueDate ? (op.dueTime ?? null) : null)
          }
          if (sets.length === 0) continue
          set('updated_at', now)
          const info = db
            .prepare(`UPDATE task SET ${sets.join(', ')} WHERE id = ? AND column_status != 'done'`)
            .run(...params, op.taskId)
          if (info.changes > 0) updatedTaskIds.push(op.taskId)
          const row = db.prepare('SELECT project_id FROM task WHERE id = ?').get(op.taskId) as
            { project_id: string | null } | undefined
          if (row?.project_id) touchedProjects.add(row.project_id)
        } else if (op.kind === 'create_reminder') {
          createdReminderIds.push(insertScheduledReminder(db, { ...op, origin: 'ai' }, now))
        } else if (op.kind === 'set_property') {
          const propertyId = upsertProperty(db, { ...op, origin: 'ai', sourceId: null }, now)
          if (propertyId) propertyIds.push(propertyId)
          if (op.entityKind === 'project') touchedProjects.add(op.entityId)
        } else if (op.kind === 'delete_reminder') {
          db.prepare('DELETE FROM scheduled_reminder WHERE id = ?').run(op.reminderId)
          deletedReminderIds.push(op.reminderId)
        }
      }

      const taskProjStmt = db.prepare('SELECT project_id FROM task WHERE id = ?')
      const closeStmt = db.prepare(
        `UPDATE task
         SET column_status = 'done', completed_at = ?, closed_by_event_id = ?, updated_at = ?
         WHERE id = ? AND column_status != 'done'`,
      )
      for (const op of operations) {
        if (op.kind !== 'complete_task') continue
        const row = taskProjStmt.get(op.taskId) as { project_id: string | null } | undefined
        const closedByEventId = row?.project_id
          ? (createdEventByProject.get(row.project_id) ?? null)
          : null
        const info = closeStmt.run(now, closedByEventId, now, op.taskId)
        if (info.changes > 0) completedTaskIds.push(op.taskId)
        if (row?.project_id) touchedProjects.add(row.project_id)
      }

      const touchProject = db.prepare('UPDATE project SET updated_at = ? WHERE id = ?')
      for (const projectId of touchedProjects) {
        touchProject.run(now, projectId)
      }
    }).immediate()

    return ok({
      eventIds,
      noteIds,
      createdTaskIds,
      completedTaskIds,
      createdDocPageIds,
      updatedDocPageIds,
      updatedTaskIds,
      createdReminderIds,
      deletedReminderIds,
      propertyIds,
    })
  } catch (error) {
    return mapSqliteError(error)
  }
}
