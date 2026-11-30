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

describe('M3 checklist & M4 sources / découpage manuel', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-src-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  it('gère les sous-tâches (checklist) et la position Kanban', () => {
    const t = dispatchWorkspace(db, 'taskCreate', {
      projectId: null,
      title: 'Préparer dossier M3',
      priority: 'high',
      importance: 3,
      dueDate: '2026-12-01',
    })
    if (!t.ok) throw new Error('taskCreate failed')
    const taskId = t.value.id

    const c1 = dispatchWorkspace(db, 'taskChecklistAdd', {
      taskId,
      label: 'Vérifier les priorités',
    })
    const c2 = dispatchWorkspace(db, 'taskChecklistAdd', {
      taskId,
      label: 'Valider le tri par échéance',
    })
    expect(c1.ok).toBe(true)
    expect(c2.ok).toBe(true)
    if (!c1.ok || !c2.ok) return

    dispatchWorkspace(db, 'taskChecklistToggle', { id: c1.value.id, done: true })
    dispatchWorkspace(db, 'taskUpdate', { id: taskId, columnStatus: 'in_progress', position: 4 })

    const listRes = dispatchWorkspace(db, 'tasksList', { includeDone: true })
    expect(listRes.ok).toBe(true)
    if (!listRes.ok) return
    const loaded = listRes.value.find((item) => item.id === taskId)
    expect(loaded?.columnStatus).toBe('in_progress')
    expect(loaded?.position).toBe(4)
    expect(loaded?.checklist).toHaveLength(2)
    expect(loaded?.checklist[0]?.done).toBe(true)
    expect(loaded?.checklist[1]?.done).toBe(false)

    dispatchWorkspace(db, 'taskChecklistDelete', { id: c2.value.id })
    const afterDelete = dispatchWorkspace(db, 'tasksList', { includeDone: true })
    if (afterDelete.ok) {
      expect(afterDelete.value[0]?.checklist).toHaveLength(1)
    }
  })

  it('crée un nouveau projet, clôture des tâches et gère la proposition IA en attente', () => {
    const existing = dispatchWorkspace(db, 'projectCreate', { name: 'Alpha', color: PALETTE[0] })
    if (!existing.ok) throw new Error('setup failed')
    const open = dispatchWorkspace(db, 'taskCreate', {
      projectId: existing.value.id,
      title: 'Attendre la validation Paul',
    })
    if (!open.ok) throw new Error('setup failed')

    const ingested = createIngestedSource(db, {
      kind: 'email',
      title: 'Re: validation',
      senderOrAuthor: 'Paul',
      participants: ['Paul'],
      occurredAt: '2026-11-25',
      rawText: 'C’est validé. Lancez aussi le chantier Zéro.',
      contentHash: 'd'.repeat(64),
      externalRef: '',
      attachments: [],
    })

    const proposal = {
      model: 'm',
      generatedAt: '2026-11-25T10:00:00.000Z',
      splits: [
        {
          title: 'Validation',
          rawExcerpt: '',
          summary: 'Validé par Paul',
          eventType: 'email' as const,
          occurredAt: '2026-11-25',
          reason: '',
          target: { kind: 'project' as const, projectId: existing.value.id },
          topicIds: [],
          tasks: [],
          closeTaskIds: [open.value.id],
        },
      ],
    }
    expect(
      dispatchWorkspace(db, 'sourceAnalysisSave', { sourceId: ingested.sourceId, proposal }).ok,
    ).toBe(true)
    const saved = dispatchWorkspace(db, 'sourceAnalysisGet', { sourceId: ingested.sourceId })
    expect(saved.ok && saved.value?.splits[0]?.title).toBe('Validation')

    // Nom déjà pris : transaction annulée, rien n'est créé ni clos.
    const duplicate = dispatchWorkspace(db, 'sourceCommitManual', {
      sourceId: ingested.sourceId,
      items: [
        {
          projectId: null,
          newProject: { name: 'alpha' },
          event: { eventType: 'update', occurredAt: '2026-11-25', title: 'Doublon' },
          closeTaskIds: [open.value.id],
        },
      ],
    })
    expect(duplicate).toEqual({ ok: false, error: 'duplicate-name' })
    const stillOpen = dispatchWorkspace(db, 'tasksList', { includeDone: false })
    expect(stillOpen.ok && stillOpen.value.map((task) => task.id)).toEqual([open.value.id])

    const commit = dispatchWorkspace(db, 'sourceCommitManual', {
      sourceId: ingested.sourceId,
      items: [
        {
          projectId: existing.value.id,
          event: { eventType: 'email', occurredAt: '2026-11-25', title: 'Validation reçue' },
          closeTaskIds: [open.value.id],
        },
        {
          projectId: null,
          newProject: { name: 'Chantier Zéro', description: 'Nouveau', aliases: ['CZ'] },
          event: { eventType: 'update', occurredAt: '2026-11-25', title: 'Lancement' },
          tasks: [{ title: 'Cadrer le chantier', priority: 'high' }],
        },
      ],
    })
    expect(commit.ok).toBe(true)
    if (!commit.ok) return
    expect(commit.value.projectIds).toHaveLength(1)
    expect(commit.value.closedTaskIds).toEqual([open.value.id])
    expect(commit.value.eventIds).toHaveLength(2)

    const done = dispatchWorkspace(db, 'tasksList', {
      projectId: existing.value.id,
      includeDone: true,
    })
    const closed = done.ok ? done.value[0] : undefined
    expect(closed?.columnStatus).toBe('done')
    expect(closed?.closedByEventId).toBe(commit.value.eventIds[0])

    const projects = dispatchWorkspace(db, 'projectsList', {})
    expect(projects.ok && projects.value.map((project) => project.name).sort()).toEqual([
      'Alpha',
      'Chantier Zéro',
    ])
    const after = dispatchWorkspace(db, 'sourceAnalysisGet', { sourceId: ingested.sourceId })
    expect(after.ok && after.value).toBeNull()
  })

  it('ingère une source avec détection de doublon puis la découpe sur plusieurs cibles', () => {
    const p1 = dispatchWorkspace(db, 'projectCreate', { name: 'Alpha', color: PALETTE[0] })
    const p2 = dispatchWorkspace(db, 'projectCreate', { name: 'Beta', color: PALETTE[1] })
    const topic = dispatchWorkspace(db, 'topicCreate', { name: 'Sécurité', color: PALETTE[2] })
    if (!p1.ok || !p2.ok || !topic.ok) throw new Error('setup failed')

    const ingested = createIngestedSource(db, {
      kind: 'email',
      title: 'Point hebdo Alpha & SSO',
      senderOrAuthor: 'Paul <paul@example.com>',
      participants: ['Paul <paul@example.com>', 'Yannick'],
      occurredAt: '2026-11-24',
      rawText: 'Sujet 1 Alpha validé.\nSujet 2 : Répondre à Yannick avant vendredi.',
      contentHash: 'a'.repeat(64),
      externalRef: '<msg-01@example.com>',
      attachments: [
        {
          filename: 'schema.png',
          mimeType: 'image/png',
          sizeBytes: 512,
          sha256: 'b'.repeat(64),
          extractedText: '',
          storageRef: `${'b'.repeat(64)}.png`,
          isImage: true,
        },
      ],
    })
    expect(ingested.duplicateOfId).toBeNull()

    const duplicate = createIngestedSource(db, {
      kind: 'email',
      title: 'Point hebdo Alpha & SSO',
      senderOrAuthor: 'Paul <paul@example.com>',
      participants: ['Paul <paul@example.com>'],
      occurredAt: '2026-11-24',
      rawText: 'Copie identique',
      contentHash: 'a'.repeat(64),
      externalRef: '<msg-01@example.com>',
      attachments: [],
    })
    expect(duplicate.sourceId).toBe(ingested.sourceId)
    expect(duplicate.duplicateOfId).toBe(ingested.sourceId)

    const overviewBefore = dispatchWorkspace(db, 'workspaceOverview', {})
    if (overviewBefore.ok) {
      expect(overviewBefore.value.pendingInboxCount).toBe(1)
    }

    // Rejet transactionnel si une référence projet est invalide
    const invalidCommit = dispatchWorkspace(db, 'sourceCommitManual', {
      sourceId: ingested.sourceId,
      items: [
        {
          projectId: '019abcde-0000-7000-8000-999999999999',
          event: {
            eventType: 'email',
            occurredAt: '2026-11-24',
            title: 'Invalide',
          },
        },
      ],
    })
    expect(invalidCommit).toEqual({ ok: false, error: 'invalid-reference' })

    // Découpage manuel multi-sujets : Alpha (événement + tâche) + transverse autonome (note + tâche)
    const commit = dispatchWorkspace(db, 'sourceCommitManual', {
      sourceId: ingested.sourceId,
      markProcessed: true,
      items: [
        {
          projectId: p1.value.id,
          event: {
            eventType: 'email',
            occurredAt: '2026-11-24',
            title: 'Validation Alpha',
            content: 'Alpha validé par Paul.',
            actors: ['Paul'],
            topicIds: [topic.value.id],
          },
          tasks: [{ title: 'Mettre à jour dossier Alpha', priority: 'high' }],
        },
        {
          projectId: null,
          note: {
            title: 'Mémo transverse Yannick',
            bodyMarkdown: 'Point sécurité demandé par Yannick.',
            topicIds: [topic.value.id],
          },
          tasks: [{ title: 'Répondre à Yannick', priority: 'urgent', dueDate: '2026-11-27' }],
        },
      ],
    })
    expect(commit.ok).toBe(true)
    if (!commit.ok) return
    expect(commit.value.eventIds).toHaveLength(1)
    expect(commit.value.noteIds).toHaveLength(1)
    expect(commit.value.taskIds).toHaveLength(2)

    const sourceAfter = dispatchWorkspace(db, 'sourceGet', { id: ingested.sourceId })
    expect(sourceAfter.ok).toBe(true)
    if (sourceAfter.ok) {
      expect(sourceAfter.value.status).toBe('processed')
      expect(sourceAfter.value.attachments).toHaveLength(1)
    }

    const timeline = dispatchWorkspace(db, 'projectTimeline', { projectId: p1.value.id })
    expect(timeline.ok).toBe(true)
    if (timeline.ok) {
      const ev = timeline.value.find((e) => e.kind === 'event')
      expect(ev?.kind === 'event' ? ev.event.sourceId : null).toBe(ingested.sourceId)
    }

    const overviewAfter = dispatchWorkspace(db, 'workspaceOverview', {})
    if (overviewAfter.ok) {
      expect(overviewAfter.value.pendingInboxCount).toBe(0)
      expect(overviewAfter.value.priorityTasks[0]?.title).toBe('Répondre à Yannick')
    }
  })
})
