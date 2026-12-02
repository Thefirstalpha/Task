import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { MIGRATIONS, migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'

const TASK_ID = '019abcde-0000-7000-8000-000000000042'

describe('Rappels de tâches : persistance', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-reminders-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
    db.prepare(
      `INSERT INTO task (id, project_id, source_note_id, source_event_id, closed_by_event_id,
         title, description, column_status, priority, importance, due_date, due_time, waiting_on,
         position, completed_at, created_at, updated_at)
       VALUES (?, NULL, NULL, NULL, NULL, 'Relancer', '', 'todo', 'urgent', 2, '2026-12-02', '12:00',
         '', 0, NULL, '2026-12-01T09:00:00Z', '2026-12-01T09:00:00Z')`,
    ).run(TASK_ID)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  it('enregistre le dernier rappel par tâche et le relit', () => {
    const record = (kind: 'deadline-soon' | 'critical' | 'routine', dueKey: string) =>
      dispatchWorkspace(db, 'taskRemindersRecord', { items: [{ taskId: TASK_ID, kind, dueKey }] })
    expect(record('routine', '').ok).toBe(true)
    expect(record('deadline-soon', '2026-12-02 12:00').ok).toBe(true)

    const list = dispatchWorkspace(db, 'taskRemindersList', {})
    if (!list.ok) throw new Error('taskRemindersList failed')
    expect(list.value).toHaveLength(1)
    expect(list.value[0]).toMatchObject({
      taskId: TASK_ID,
      lastKind: 'deadline-soon',
      lastDueKey: '2026-12-02 12:00',
    })
  })

  it('supprime l’état du rappel avec la tâche', () => {
    dispatchWorkspace(db, 'taskRemindersRecord', {
      items: [{ taskId: TASK_ID, kind: 'critical', dueKey: '2026-12-02 12:00' }],
    })
    dispatchWorkspace(db, 'taskDelete', { id: TASK_ID })
    const list = dispatchWorkspace(db, 'taskRemindersList', {})
    if (!list.ok) throw new Error('taskRemindersList failed')
    expect(list.value).toEqual([])
  })

  it('la migration v9 conserve le journal IA et accepte le libellé « reminders »', async () => {
    const legacyDir = await mkdtemp(join(tmpdir(), 'task-reminders-v8-'))
    const legacy = openEncryptedDatabase(
      join(legacyDir, 'task.sqlite'),
      randomBytes(DATABASE_KEY_BYTES),
      {
        create: true,
      },
    )
    try {
      migrate(legacy, MIGRATIONS.slice(0, 8))
      legacy
        .prepare(
          `INSERT INTO ai_usage (occurred_at, feature, provider, model, input_tokens, output_tokens,
             cache_read_tokens, cache_write_tokens, cost_usd)
           VALUES ('2026-12-01T10:00:00Z', 'chat', 'anthropic', 'claude-opus-5-5', 100, 50, 0, 0, 0.001)`,
        )
        .run()

      migrate(legacy)

      const kept = legacy.prepare('SELECT COUNT(*) AS n FROM ai_usage').get() as { n: number }
      expect(kept.n).toBe(1)
      expect(() =>
        legacy
          .prepare(
            `INSERT INTO ai_usage (occurred_at, feature, provider, model, input_tokens, output_tokens)
             VALUES ('2026-12-02T10:00:00Z', 'reminders', 'anthropic', 'claude-haiku-5-5', 10, 5)`,
          )
          .run(),
      ).not.toThrow()
    } finally {
      closeDatabase(legacy)
      await rm(legacyDir, { recursive: true, force: true })
    }
  })
})
