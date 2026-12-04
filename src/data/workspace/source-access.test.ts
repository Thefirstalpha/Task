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

describe('accès complet aux sources (recherche des pièces jointes, lecture d’un événement)', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-src-access-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  function ingestBacklog(): string {
    return createIngestedSource(db, {
      kind: 'document',
      title: 'Backlog DDI',
      senderOrAuthor: 'Equipe réseau',
      participants: [],
      occurredAt: '2026-12-02',
      rawText: 'Voir le fichier joint.',
      contentHash: 'e'.repeat(64),
      externalRef: '',
      attachments: [
        {
          filename: 'backlog.xlsx',
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          sizeBytes: 1024,
          sha256: 'f'.repeat(64),
          extractedText: '| Domaine | Fonctionnalité |\n| IPAM | Réconciliation automatique |',
          storageRef: 'f'.repeat(64),
          isImage: false,
        },
      ],
    }).sourceId
  }

  it('trouve une source par le texte de sa pièce jointe, puis l’oublie à sa suppression', () => {
    const sourceId = ingestBacklog()

    const found = dispatchWorkspace(db, 'workspaceSearch', { query: 'réconciliation' })
    expect(found.ok && found.value.map((item) => [item.kind, item.id])).toEqual([
      ['source', sourceId],
    ])

    // Modifier la source ne fait pas perdre l'indexation de ses pièces jointes.
    dispatchWorkspace(db, 'sourceUpdateStatus', { id: sourceId, status: 'processed' })
    const afterUpdate = dispatchWorkspace(db, 'workspaceSearch', { query: 'réconciliation' })
    expect(afterUpdate.ok && afterUpdate.value).toHaveLength(1)

    expect(dispatchWorkspace(db, 'sourceDelete', { id: sourceId }).ok).toBe(true)
    const afterDelete = dispatchWorkspace(db, 'workspaceSearch', { query: 'réconciliation' })
    expect(afterDelete.ok && afterDelete.value).toEqual([])
    const leftovers = db
      .prepare("SELECT count(*) AS n FROM search_index WHERE kind = 'source'")
      .get() as { n: number }
    expect(leftovers.n).toBe(0)
  })

  it('lit un événement par son identifiant avec le lien vers sa source', () => {
    const sourceId = ingestBacklog()
    const project = dispatchWorkspace(db, 'projectCreate', { name: 'DDI', color: PALETTE[0] })
    if (!project.ok) throw new Error('setup failed')
    const event = dispatchWorkspace(db, 'projectEventCreate', {
      projectId: project.value.id,
      sourceId,
      eventType: 'update',
      occurredAt: '2026-12-02',
      title: 'Backlog des fonctionnalités DDI',
      content: 'Résumé du backlog.',
    })
    if (!event.ok) throw new Error('setup failed')

    const loaded = dispatchWorkspace(db, 'projectEventGet', { id: event.value.id })
    expect(loaded.ok && loaded.value).toMatchObject({
      id: event.value.id,
      projectId: project.value.id,
      sourceId,
      content: 'Résumé du backlog.',
    })

    const missing = dispatchWorkspace(db, 'projectEventGet', {
      id: '019abcde-0000-7000-8000-00000000ffff',
    })
    expect(missing).toEqual({ ok: false, error: 'not-found' })
  })
})
