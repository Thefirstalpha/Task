import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PALETTE } from '@shared/workspace/palette'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { MIGRATIONS, migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'

describe('Documentation structurée par projet', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-docs-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  it('gère les pages hiérarchiques, évite les cycles et indexe dans FTS5', () => {
    const p = dispatchWorkspace(db, 'projectCreate', {
      name: 'Refonte SSO',
      code: 'SSO',
      color: PALETTE[0],
    })
    if (!p.ok) throw new Error('projectCreate failed')

    const root = dispatchWorkspace(db, 'projectDocCreate', {
      projectId: p.value.id,
      title: 'Architecture globale',
      bodyMarkdown: '# Architecture\n\nUtilisation d’OIDC avec PKCE.',
    })
    if (!root.ok) throw new Error('projectDocCreate root failed')

    const child = dispatchWorkspace(db, 'projectDocCreate', {
      projectId: p.value.id,
      parentId: root.value.id,
      title: 'Flux OAuth2',
      bodyMarkdown: 'Détail des scopes et tokens.',
    })
    if (!child.ok) throw new Error('projectDocCreate child failed')

    const cycle = dispatchWorkspace(db, 'projectDocUpdate', {
      id: root.value.id,
      parentId: child.value.id,
    })
    expect(cycle.ok).toBe(false)

    const list = dispatchWorkspace(db, 'projectDocsList', { projectId: p.value.id })
    if (!list.ok) throw new Error('projectDocsList failed')
    expect(list.value).toHaveLength(2)
    expect(list.value[1]?.parentId).toBe(root.value.id)

    const fts = dispatchWorkspace(db, 'workspaceSearch', { query: 'PKCE' })
    if (!fts.ok) throw new Error('workspaceSearch failed')
    expect(fts.value).toHaveLength(1)
    expect(fts.value[0]?.kind).toBe('doc')
    expect(fts.value[0]?.projectId).toBe(p.value.id)

    const upd = dispatchWorkspace(db, 'projectDocUpdate', {
      id: root.value.id,
      bodyMarkdown: '# Architecture\n\nMigration vers WebAuthn.',
    })
    expect(upd.ok).toBe(true)

    const fetched = dispatchWorkspace(db, 'projectDocGet', { id: root.value.id })
    if (!fetched.ok) throw new Error('projectDocGet failed')
    expect(fetched.value.bodyMarkdown).toContain('WebAuthn')
    expect(fetched.value.projectId).toBe(p.value.id)

    const oldFts = dispatchWorkspace(db, 'workspaceSearch', { query: 'PKCE' })
    if (!oldFts.ok) throw new Error('oldFts failed')
    expect(oldFts.value).toHaveLength(0)

    const newFts = dispatchWorkspace(db, 'workspaceSearch', { query: 'WebAuthn' })
    if (!newFts.ok) throw new Error('newFts failed')
    expect(newFts.value).toHaveLength(1)

    dispatchWorkspace(db, 'projectDocDelete', { id: root.value.id })
    const afterDelete = dispatchWorkspace(db, 'projectDocsList', { projectId: p.value.id })
    if (!afterDelete.ok) throw new Error('afterDelete failed')
    expect(afterDelete.value).toHaveLength(1)
    expect(afterDelete.value[0]?.parentId).toBeNull()
    expect(dispatchWorkspace(db, 'projectDocGet', { id: root.value.id }).ok).toBe(false)
  })

  it('sauvegarde et applique une proposition IA de documentation après validation', () => {
    const p = dispatchWorkspace(db, 'projectCreate', {
      name: 'Portail Client',
      color: PALETTE[1],
    })
    if (!p.ok) throw new Error('projectCreate failed')

    const existing = dispatchWorkspace(db, 'projectDocCreate', {
      projectId: p.value.id,
      title: 'Vue d’ensemble',
      bodyMarkdown: 'Version initiale.',
    })
    if (!existing.ok) throw new Error('projectDocCreate failed')

    const saved = dispatchWorkspace(db, 'projectDocProposalSave', {
      projectId: p.value.id,
      proposal: {
        model: 'claude-sonnet-4-5',
        generatedAt: '2026-11-25T10:00:00.000Z',
        summary: 'Mise à jour suite au jalon bêta.',
        operations: [
          {
            kind: 'update_page',
            pageId: existing.value.id,
            title: 'Vue d’ensemble',
            bodyMarkdown: 'Version validée après bêta.',
            reason: 'Ajout du statut bêta.',
          },
          {
            kind: 'create_page',
            title: 'Décisions techniques',
            parentId: existing.value.id,
            bodyMarkdown: 'Choix de SQLCipher.',
            reason: 'Nouvelle décision consignée.',
          },
        ],
      },
    })
    expect(saved.ok).toBe(true)

    const loaded = dispatchWorkspace(db, 'projectDocProposalGet', { projectId: p.value.id })
    if (!loaded.ok) throw new Error('projectDocProposalGet failed')
    expect(loaded.value?.operations).toHaveLength(2)

    const applied = dispatchWorkspace(db, 'projectDocProposalApply', {
      projectId: p.value.id,
      operations: loaded.value?.operations ?? [],
    })
    if (!applied.ok) throw new Error('projectDocProposalApply failed')
    expect(applied.value.updatedPageIds).toEqual([existing.value.id])
    expect(applied.value.createdPageIds).toHaveLength(1)

    const docs = dispatchWorkspace(db, 'projectDocsList', { projectId: p.value.id })
    if (!docs.ok) throw new Error('projectDocsList failed')
    expect(docs.value).toHaveLength(2)
    expect(docs.value.every((d) => d.aiSuggested)).toBe(true)

    const cleared = dispatchWorkspace(db, 'projectDocProposalGet', { projectId: p.value.id })
    if (!cleared.ok) throw new Error('cleared failed')
    expect(cleared.value).toBeNull()
  })

  it('historise chaque version du contenu, quel que soit l’auteur', () => {
    const p = dispatchWorkspace(db, 'projectCreate', { name: 'Historique', color: PALETTE[2] })
    if (!p.ok) throw new Error('projectCreate failed')
    const parent = dispatchWorkspace(db, 'projectDocCreate', {
      projectId: p.value.id,
      title: 'Racine',
    })
    const page = dispatchWorkspace(db, 'projectDocCreate', {
      projectId: p.value.id,
      title: 'Glossaire',
      bodyMarkdown: 'v1',
    })
    if (!parent.ok || !page.ok) throw new Error('projectDocCreate failed')

    expect(
      dispatchWorkspace(db, 'projectDocUpdate', { id: page.value.id, bodyMarkdown: 'v2' }).ok,
    ).toBe(true)
    // Déplacement ou contenu identique : pas de nouvelle version.
    dispatchWorkspace(db, 'projectDocUpdate', {
      id: page.value.id,
      parentId: parent.value.id,
      title: 'Glossaire',
      bodyMarkdown: 'v2',
    })
    expect(
      dispatchWorkspace(db, 'aiChatApply', {
        operations: [
          {
            kind: 'update_doc_page',
            pageId: page.value.id,
            title: 'Glossaire IA',
            bodyMarkdown: 'v3',
          },
        ],
      }).ok,
    ).toBe(true)

    const revisions = dispatchWorkspace(db, 'projectDocRevisionsList', { pageId: page.value.id })
    if (!revisions.ok) throw new Error('projectDocRevisionsList failed')
    expect(revisions.value.map((r) => [r.title, r.bodyMarkdown, r.origin])).toEqual([
      ['Glossaire IA', 'v3', 'ai'],
      ['Glossaire', 'v2', 'user'],
      ['Glossaire', 'v1', 'user'],
    ])

    dispatchWorkspace(db, 'projectDocDelete', { id: page.value.id })
    expect(dispatchWorkspace(db, 'projectDocRevisionsList', { pageId: page.value.id }).ok).toBe(
      false,
    )
    const orphans = db
      .prepare('SELECT COUNT(*) AS n FROM project_doc_revision WHERE page_id = ?')
      .get(page.value.id) as { n: number }
    expect(orphans.n).toBe(0)
  })
})

describe('Migration v6 : historique des pages de doc', () => {
  it('initialise une première version pour les pages existantes', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'task-docs-v6-'))
    const db = openEncryptedDatabase(
      join(directory, 'task.sqlite'),
      randomBytes(DATABASE_KEY_BYTES),
      {
        create: true,
      },
    )
    try {
      migrate(db, MIGRATIONS.slice(0, 5))
      const p = dispatchWorkspace(db, 'projectCreate', { name: 'Ancien', color: PALETTE[0] })
      if (!p.ok) throw new Error('projectCreate failed')
      const page = dispatchWorkspace(db, 'projectDocCreate', {
        projectId: p.value.id,
        title: 'Existante',
        bodyMarkdown: 'Contenu d’avant la v6',
      })
      if (!page.ok) throw new Error('projectDocCreate failed')

      migrate(db)

      const revisions = dispatchWorkspace(db, 'projectDocRevisionsList', { pageId: page.value.id })
      if (!revisions.ok) throw new Error('projectDocRevisionsList failed')
      expect(revisions.value).toHaveLength(1)
      expect(revisions.value[0]).toMatchObject({
        title: 'Existante',
        bodyMarkdown: 'Contenu d’avant la v6',
        origin: 'user',
      })
    } finally {
      closeDatabase(db)
      await rm(directory, { recursive: true, force: true })
    }
  })
})
