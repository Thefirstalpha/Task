import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { WORKSPACE_INPUTS } from '@shared/workspace/schemas'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'

describe('commentaires de tâche (données)', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-comments-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  const createTask = (): string => {
    const created = dispatchWorkspace(db, 'taskCreate', { title: 'Migration DNS' })
    if (!created.ok) throw new Error('création impossible')
    return created.value.id
  }

  it('date chaque commentaire et les liste du plus récent au plus ancien', () => {
    const taskId = createTask()
    const first = dispatchWorkspace(db, 'taskCommentAdd', { taskId, body: 'Devis demandé' })
    const second = dispatchWorkspace(db, 'taskCommentAdd', {
      taskId,
      body: 'Devis reçu\nValidation en COPIL',
    })
    expect(first.ok && second.ok).toBe(true)

    const listed = dispatchWorkspace(db, 'taskCommentsList', { taskId })
    expect(listed.ok).toBe(true)
    if (!listed.ok) return
    expect(listed.value.map((comment) => comment.body)).toEqual([
      'Devis reçu\nValidation en COPIL',
      'Devis demandé',
    ])
    expect(listed.value.every((comment) => !Number.isNaN(Date.parse(comment.createdAt)))).toBe(true)
  })

  it('supprime un commentaire, et tous ceux d’une tâche supprimée', () => {
    const taskId = createTask()
    const added = dispatchWorkspace(db, 'taskCommentAdd', { taskId, body: 'À relancer' })
    if (!added.ok) throw new Error('ajout impossible')
    dispatchWorkspace(db, 'taskCommentAdd', { taskId, body: 'Relancé' })

    expect(dispatchWorkspace(db, 'taskCommentDelete', { id: added.value.id })).toEqual({
      ok: true,
      value: null,
    })
    const remaining = dispatchWorkspace(db, 'taskCommentsList', { taskId })
    expect(remaining.ok && remaining.value.map((comment) => comment.body)).toEqual(['Relancé'])

    dispatchWorkspace(db, 'taskDelete', { id: taskId })
    const count = db.prepare('SELECT COUNT(*) AS n FROM task_comment').get() as { n: number }
    expect(count.n).toBe(0)
  })

  it('refuse un commentaire vide ou rattaché à une tâche inconnue', () => {
    expect(
      WORKSPACE_INPUTS.taskCommentAdd.safeParse({
        taskId: '019abcde-0000-7000-8000-000000000001',
        body: '   ',
      }).success,
    ).toBe(false)
    const unknown = dispatchWorkspace(db, 'taskCommentAdd', {
      taskId: '019abcde-0000-7000-8000-000000000001',
      body: 'Orphelin',
    })
    expect(unknown).toMatchObject({ ok: false })
  })

  it('enregistre le motif de fermeture avec la fermeture, et seulement à ce moment', () => {
    const taskId = createTask()
    expect(
      dispatchWorkspace(db, 'taskUpdate', { id: taskId, title: 'Renommée', closingComment: 'x' }),
    ).toMatchObject({ ok: false, error: 'invalid-reference' })

    expect(
      dispatchWorkspace(db, 'taskUpdate', {
        id: taskId,
        columnStatus: 'done',
        closingComment: 'Doublon de la migration DHCP',
      }),
    ).toEqual({ ok: true, value: null })
    const listed = dispatchWorkspace(db, 'taskCommentsList', { taskId })
    expect(listed.ok && listed.value).toMatchObject([
      { kind: 'closing', body: 'Doublon de la migration DHCP' },
    ])

    // Déjà fermée : un nouveau motif est refusé (il passe par un commentaire de suivi).
    expect(
      dispatchWorkspace(db, 'taskUpdate', {
        id: taskId,
        columnStatus: 'done',
        closingComment: 'y',
      }),
    ).toMatchObject({ ok: false })
  })

  it('ferme sans motif quand aucun n’est saisi', () => {
    const taskId = createTask()
    const input = WORKSPACE_INPUTS.taskUpdate.parse({
      id: taskId,
      columnStatus: 'done',
      closingComment: '  ',
    })
    expect(dispatchWorkspace(db, 'taskUpdate', input)).toEqual({ ok: true, value: null })
    const listed = dispatchWorkspace(db, 'taskCommentsList', { taskId })
    expect(listed.ok && listed.value).toEqual([])
  })
})
