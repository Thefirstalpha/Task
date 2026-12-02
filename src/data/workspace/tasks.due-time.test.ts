import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { MIGRATIONS, migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'

describe('Heure d’échéance des tâches', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-due-time-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  const createTask = (extra: Record<string, unknown>) => {
    const result = dispatchWorkspace(db, 'taskCreate', {
      title: 'Relancer Marc',
      ...extra,
    })
    if (!result.ok) throw new Error(`taskCreate failed: ${result.error}`)
    return result.value.id
  }
  const getTask = (id: string) => {
    const list = dispatchWorkspace(db, 'tasksList', { includeDone: true })
    if (!list.ok) throw new Error('tasksList failed')
    const task = list.value.find((t) => t.id === id)
    if (!task) throw new Error('task missing')
    return task
  }

  it('enregistre une heure avec la date, la relit, puis la conserve au report', () => {
    const id = createTask({ dueDate: '2026-12-02', dueTime: '12:00' })
    expect(getTask(id)).toMatchObject({ dueDate: '2026-12-02', dueTime: '12:00' })

    expect(dispatchWorkspace(db, 'taskUpdate', { id, dueDate: '2026-12-03' }).ok).toBe(true)
    expect(getTask(id)).toMatchObject({ dueDate: '2026-12-03', dueTime: '12:00' })
  })

  it('efface l’heure quand la date est effacée, et refuse une heure sans date', () => {
    const id = createTask({ dueDate: '2026-12-02', dueTime: '12:00' })
    expect(dispatchWorkspace(db, 'taskUpdate', { id, dueDate: null }).ok).toBe(true)
    expect(getTask(id)).toMatchObject({ dueDate: null, dueTime: null })

    expect(dispatchWorkspace(db, 'taskUpdate', { id, dueTime: '09:00' }).ok).toBe(false)
    expect(
      dispatchWorkspace(db, 'taskUpdate', { id, dueDate: '2026-12-04', dueTime: '09:00' }).ok,
    ).toBe(true)
    expect(getTask(id)).toMatchObject({ dueDate: '2026-12-04', dueTime: '09:00' })
  })

  it('ignore une heure transmise sans date à la création', () => {
    const id = createTask({ dueTime: '09:00', projectId: null })
    expect(getTask(id)).toMatchObject({ dueDate: null, dueTime: null })
  })

  it('rejette une heure impossible au niveau de la base', () => {
    const id = createTask({ dueDate: '2026-12-02' })
    expect(() => db.prepare("UPDATE task SET due_time = '25:00' WHERE id = ?").run(id)).toThrow()
    expect(() => db.prepare("UPDATE task SET due_time = '9:30' WHERE id = ?").run(id)).toThrow()
    expect(getTask(id).dueTime).toBeNull()
  })

  it('migre une base v7 existante sans perdre les tâches', async () => {
    const legacyDir = await mkdtemp(join(tmpdir(), 'task-due-time-v7-'))
    const legacy = openEncryptedDatabase(
      join(legacyDir, 'task.sqlite'),
      randomBytes(DATABASE_KEY_BYTES),
      {
        create: true,
      },
    )
    try {
      migrate(legacy, MIGRATIONS.slice(0, 7))
      // Ligne écrite avec le schéma v7 (pas de colonne due_time).
      legacy
        .prepare(
          `INSERT INTO task (id, project_id, source_note_id, source_event_id, closed_by_event_id,
             title, description, column_status, priority, importance, due_date, waiting_on,
             position, completed_at, created_at, updated_at)
           VALUES ('019abcde-0000-7000-8000-000000000099', NULL, NULL, NULL, NULL, 'Ancienne tâche',
             '', 'todo', 'medium', 2, '2026-12-02', '', 0, NULL, '2026-12-01T09:00:00Z', '2026-12-01T09:00:00Z')`,
        )
        .run()

      migrate(legacy)

      const list = dispatchWorkspace(legacy, 'tasksList', { includeDone: true })
      if (!list.ok) throw new Error('tasksList failed')
      expect(list.value).toMatchObject([
        { title: 'Ancienne tâche', dueDate: '2026-12-02', dueTime: null },
      ])
    } finally {
      closeDatabase(legacy)
      await rm(legacyDir, { recursive: true, force: true })
    }
  })
})
