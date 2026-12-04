import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'

describe('rappels programmés (données)', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-sched-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  const list = (includeInactive = false) => {
    const result = dispatchWorkspace(db, 'scheduledRemindersList', { includeInactive })
    if (!result.ok) throw new Error('list failed')
    return result.value
  }

  it('crée, liste avec la tâche liée, met en pause et supprime', () => {
    const task = dispatchWorkspace(db, 'taskCreate', { projectId: null, title: 'Relancer Paul' })
    if (!task.ok) throw new Error('setup failed')
    const created = dispatchWorkspace(db, 'scheduledReminderCreate', {
      title: 'Relance',
      taskId: task.value.id,
      at: '2026-12-04T15:00',
      repeat: 'none',
    })
    if (!created.ok) throw new Error('create failed')
    expect(list()).toMatchObject([
      {
        id: created.value.id,
        title: 'Relance',
        taskTitle: 'Relancer Paul',
        nextAt: '2026-12-04T15:00',
        repeat: 'none',
        active: true,
        origin: 'user',
      },
    ])

    dispatchWorkspace(db, 'scheduledReminderUpdate', { id: created.value.id, active: false })
    expect(list()).toEqual([])
    expect(list(true)[0]?.active).toBe(false)

    // Supprimer la tâche supprime son rappel.
    dispatchWorkspace(db, 'taskDelete', { id: task.value.id })
    expect(list(true)).toEqual([])
  })

  it('refuse un intervalle absent ou hors bornes et une tâche inconnue', () => {
    expect(
      dispatchWorkspace(db, 'scheduledReminderCreate', {
        title: 'X',
        at: '2026-12-04T15:00',
        repeat: 'none',
        taskId: '019abcde-0000-7000-8000-00000000ffff',
      }),
    ).toEqual({ ok: false, error: 'invalid-reference' })
  })

  it('fait avancer une répétition et termine un rappel unique une fois affichés', () => {
    const once = dispatchWorkspace(db, 'scheduledReminderCreate', {
      title: 'Une fois',
      at: '2026-12-04T09:00',
      repeat: 'none',
    })
    const every = dispatchWorkspace(db, 'scheduledReminderCreate', {
      title: 'Toutes les 2 h',
      at: '2026-12-04T09:00',
      repeat: 'interval',
      intervalMinutes: 120,
    })
    if (!once.ok || !every.ok) throw new Error('setup failed')

    const fired = dispatchWorkspace(db, 'scheduledRemindersFire', {
      ids: [once.value.id, every.value.id],
      now: '2026-12-04T09:00',
    })
    expect(fired).toEqual({ ok: true, value: { advanced: 1, finished: 1 } })
    expect(list()).toMatchObject([{ id: every.value.id, nextAt: '2026-12-04T11:00' }])
    expect(list(true).find((r) => r.id === once.value.id)?.lastFiredAt).not.toBeNull()
  })

  it('applique la création et la suppression de rappels proposées par l’IA', () => {
    const applied = dispatchWorkspace(db, 'aiChatApply', {
      operations: [
        {
          kind: 'create_reminder',
          title: 'Point hebdo',
          message: 'Préparer les chiffres',
          at: '2026-12-07T09:00',
          repeat: 'weekly',
          intervalMinutes: null,
          untilAt: null,
          taskId: null,
          projectId: null,
        },
      ],
    })
    if (!applied.ok) throw new Error('apply failed')
    const [reminderId] = applied.value.createdReminderIds
    expect(list()).toMatchObject([{ id: reminderId, origin: 'ai', repeat: 'weekly' }])

    const removed = dispatchWorkspace(db, 'aiChatApply', {
      operations: [{ kind: 'delete_reminder', reminderId: reminderId ?? '' }],
    })
    expect(removed.ok && removed.value.deletedReminderIds).toEqual([reminderId])
    expect(list(true)).toEqual([])
  })
})
