import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PALETTE } from '@shared/workspace/palette'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'
import { createIngestedSource } from './sources'

describe('post-actions : proposition enregistrée et modification de tâches', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-impact-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  it('enregistre, relit, écarte la proposition et la supprime avec la source', () => {
    const { sourceId } = createIngestedSource(db, {
      kind: 'email',
      title: 'Planning DDI',
      senderOrAuthor: '',
      participants: [],
      occurredAt: '2026-12-02',
      rawText: 'Le lot 1 glisse au 15 janvier.',
      contentHash: 'c'.repeat(64),
      externalRef: '',
      attachments: [],
    })
    const plan = {
      model: 'm',
      generatedAt: '2026-12-04T10:00:00.000Z',
      summary: '- Échéance du lot 1 décalée',
      operations: [],
    }
    expect(dispatchWorkspace(db, 'sourceImpactGet', { sourceId })).toEqual({
      ok: true,
      value: null,
    })
    expect(dispatchWorkspace(db, 'sourceImpactSave', { sourceId, plan }).ok).toBe(true)
    expect(dispatchWorkspace(db, 'sourceImpactGet', { sourceId })).toEqual({
      ok: true,
      value: plan,
    })

    expect(dispatchWorkspace(db, 'sourceImpactDelete', { sourceId }).ok).toBe(true)
    expect(dispatchWorkspace(db, 'sourceImpactGet', { sourceId })).toEqual({
      ok: true,
      value: null,
    })

    dispatchWorkspace(db, 'sourceImpactSave', { sourceId, plan })
    dispatchWorkspace(db, 'sourceDelete', { id: sourceId })
    const left = db.prepare('SELECT count(*) AS n FROM source_impact').get() as { n: number }
    expect(left.n).toBe(0)
  })

  it('modifie uniquement les champs fournis d’une tâche ouverte, jamais une tâche terminée', () => {
    const project = dispatchWorkspace(db, 'projectCreate', { name: 'DDI', color: PALETTE[0] })
    if (!project.ok) throw new Error('setup failed')
    const open = dispatchWorkspace(db, 'taskCreate', {
      projectId: project.value.id,
      title: 'Livrer le lot 1',
      description: 'Socle IPAM',
      priority: 'medium',
      dueDate: '2026-12-20',
      dueTime: '12:00',
    })
    const done = dispatchWorkspace(db, 'taskCreate', { projectId: null, title: 'Ancienne' })
    if (!open.ok || !done.ok) throw new Error('setup failed')
    dispatchWorkspace(db, 'taskUpdate', { id: done.value.id, columnStatus: 'done' })

    const applied = dispatchWorkspace(db, 'aiChatApply', {
      operations: [
        {
          kind: 'update_task',
          taskId: open.value.id,
          priority: 'high',
          columnStatus: 'in_progress',
          dueDate: '2027-01-15',
        },
        { kind: 'update_task', taskId: done.value.id, title: 'Ne doit pas changer' },
      ],
    })
    expect(applied.ok && applied.value.updatedTaskIds).toEqual([open.value.id])

    const tasks = dispatchWorkspace(db, 'tasksList', { includeDone: true })
    if (!tasks.ok) throw new Error('tasksList failed')
    const updated = tasks.value.find((task) => task.id === open.value.id)
    expect(updated).toMatchObject({
      title: 'Livrer le lot 1',
      description: 'Socle IPAM',
      priority: 'high',
      columnStatus: 'in_progress',
      dueDate: '2027-01-15',
      // Nouvelle date sans heure : l'ancienne heure n'est pas conservée.
      dueTime: null,
    })
    expect(tasks.value.find((task) => task.id === done.value.id)?.title).toBe('Ancienne')

    dispatchWorkspace(db, 'aiChatApply', {
      operations: [{ kind: 'update_task', taskId: open.value.id, dueDate: null }],
    })
    const cleared = dispatchWorkspace(db, 'tasksList', { includeDone: false })
    expect(
      cleared.ok && cleared.value.find((task) => task.id === open.value.id)?.dueDate,
    ).toBeNull()

    const unknown = dispatchWorkspace(db, 'aiChatApply', {
      operations: [
        { kind: 'update_task', taskId: '019abcde-0000-7000-8000-00000000ffff', title: 'X' },
      ],
    })
    expect(unknown).toEqual({ ok: false, error: 'invalid-reference' })
  })
})
