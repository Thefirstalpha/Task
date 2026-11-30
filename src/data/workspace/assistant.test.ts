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

describe('M6 FTS5, briefing quotidien et bulle IA', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-m6-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  it('indexe et recherche en plein texte FTS5 (avec synchronisation sur mise à jour et suppression)', () => {
    const p = dispatchWorkspace(db, 'projectCreate', {
      name: 'Migration Sécurité',
      code: 'SEC',
      aliases: ['Okta'],
      color: PALETTE[0],
    })
    if (!p.ok) throw new Error('projectCreate failed')

    const t = dispatchWorkspace(db, 'taskCreate', {
      projectId: p.value.id,
      title: 'Configurer chiffrement DPAPI',
      description: 'Vérifier SQLCipher',
    })
    if (!t.ok) throw new Error('taskCreate failed')

    createIngestedSource(db, {
      kind: 'email',
      title: 'Note chiffrement Okta',
      senderOrAuthor: 'Marc',
      participants: ['Marc'],
      occurredAt: '2026-11-25',
      rawText: 'Compte-rendu chiffrement déployé.',
      contentHash: 'f'.repeat(64),
      externalRef: '',
      attachments: [],
    })

    // Recherche insensible aux accents et tolérante à la ponctuation
    const hitSec = dispatchWorkspace(db, 'workspaceSearch', { query: 'securite' })
    expect(hitSec.ok).toBe(true)
    if (hitSec.ok) {
      expect(hitSec.value.some((item) => item.kind === 'project' && item.id === p.value.id)).toBe(
        true,
      )
    }

    const hitChiff = dispatchWorkspace(db, 'workspaceSearch', { query: 'chiffrement "()' })
    expect(hitChiff.ok).toBe(true)
    if (hitChiff.ok) {
      expect(hitChiff.value.map((i) => i.kind).sort()).toEqual(['source', 'task'])
    }

    // Mise à jour -> index mis à jour
    dispatchWorkspace(db, 'taskUpdate', {
      id: t.value.id,
      title: 'Tâche renommée Kerberos',
    })
    const afterUpdate = dispatchWorkspace(db, 'workspaceSearch', { query: 'Kerberos' })
    expect(afterUpdate.ok && afterUpdate.value).toHaveLength(1)

    // Suppression -> retiré de l'index
    dispatchWorkspace(db, 'taskDelete', { id: t.value.id })
    const afterDelete = dispatchWorkspace(db, 'workspaceSearch', { query: 'Kerberos' })
    expect(afterDelete.ok && afterDelete.value).toHaveLength(0)
  })

  it('applique atomiquement les actions de la bulle IA et gère le cache du briefing', () => {
    const p = dispatchWorkspace(db, 'projectCreate', { name: 'Portail', color: PALETTE[1] })
    if (!p.ok) throw new Error('projectCreate failed')
    const task = dispatchWorkspace(db, 'taskCreate', {
      projectId: p.value.id,
      title: 'Audit avec Marc',
    })
    if (!task.ok) throw new Error('taskCreate failed')

    const applied = dispatchWorkspace(db, 'aiChatApply', {
      operations: [
        {
          kind: 'add_project_event',
          projectId: p.value.id,
          eventType: 'meeting',
          occurredAt: '2026-11-25',
          title: 'Audit terminé avec Marc',
          content: 'Validation obtenue.',
        },
        { kind: 'complete_task', taskId: task.value.id },
        {
          kind: 'create_task',
          projectId: null,
          title: 'Envoyer le bilan',
          description: '',
          priority: 'high',
          dueDate: '2026-11-28',
        },
      ],
    })
    expect(applied.ok).toBe(true)
    if (!applied.ok) return
    expect(applied.value.eventIds).toHaveLength(1)
    expect(applied.value.completedTaskIds).toEqual([task.value.id])
    expect(applied.value.createdTaskIds).toHaveLength(1)

    const tasks = dispatchWorkspace(db, 'tasksList', { projectId: p.value.id, includeDone: true })
    if (tasks.ok) {
      expect(tasks.value[0]?.columnStatus).toBe('done')
      expect(tasks.value[0]?.closedByEventId).toBe(applied.value.eventIds[0])
    }

    const emptyBrief = dispatchWorkspace(db, 'briefingGet', { date: '2026-11-25' })
    expect(emptyBrief.ok && emptyBrief.value).toBeNull()

    const saved = dispatchWorkspace(db, 'briefingSave', {
      briefingDate: '2026-11-25',
      summaryMarkdown: '### Priorités du jour\n- Envoyer le bilan',
      highlightedTaskIds: applied.value.createdTaskIds,
      model: 'claude-sonnet-4-5',
    })
    expect(saved.ok).toBe(true)

    const cached = dispatchWorkspace(db, 'briefingGet', { date: '2026-11-25' })
    expect(cached.ok && cached.value?.summaryMarkdown).toContain('Envoyer le bilan')
  })

  it('crée et met à jour des pages de documentation via aiChatApply', () => {
    const p = dispatchWorkspace(db, 'projectCreate', { name: 'Réseau', color: PALETTE[0] })
    if (!p.ok) throw new Error('projectCreate failed')

    const existing = dispatchWorkspace(db, 'projectDocCreate', {
      projectId: p.value.id,
      parentId: null,
      title: 'Architecture',
      bodyMarkdown: 'Initial',
    })
    if (!existing.ok) throw new Error('projectDocCreate failed')

    const applied = dispatchWorkspace(db, 'aiChatApply', {
      operations: [
        {
          kind: 'create_doc_page',
          projectId: p.value.id,
          parentId: existing.value.id,
          title: 'Plan de reprise',
          bodyMarkdown: '## Étapes\n\n- Bascule',
        },
        {
          kind: 'update_doc_page',
          pageId: existing.value.id,
          title: 'Architecture réseau',
          bodyMarkdown: '## Schéma\n\nMis à jour par IA.',
        },
      ],
    })
    expect(applied.ok).toBe(true)
    if (!applied.ok) return
    expect(applied.value.createdDocPageIds).toHaveLength(1)
    expect(applied.value.updatedDocPageIds).toEqual([existing.value.id])

    const docs = dispatchWorkspace(db, 'projectDocsList', { projectId: p.value.id })
    expect(docs.ok).toBe(true)
    if (docs.ok) {
      expect(docs.value).toHaveLength(2)
      expect(docs.value.find((d) => d.id === existing.value.id)?.bodyMarkdown).toContain(
        'Mis à jour par IA.',
      )
      expect(docs.value.find((d) => d.title === 'Plan de reprise')?.parentId).toBe(
        existing.value.id,
      )
    }
  })
})
