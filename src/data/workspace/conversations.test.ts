import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { conversationTitleOf } from '@shared/ai/conversation'
import { PALETTE } from '@shared/workspace/palette'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'

const ID = '019abcde-0000-7000-8000-000000000040'

describe('historique des conversations IA (données)', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-conv-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  it('enregistre, met à jour, liste, relit et supprime une discussion', () => {
    const project = dispatchWorkspace(db, 'projectCreate', { name: 'DDI', color: PALETTE[0] })
    if (!project.ok) throw new Error('setup failed')
    const first = [{ role: 'user' as const, content: 'Backlog DDI ?' }]
    expect(
      dispatchWorkspace(db, 'aiConversationSave', {
        id: ID,
        title: conversationTitleOf(first),
        projectId: project.value.id,
        messages: first,
      }).ok,
    ).toBe(true)

    const longer = [
      ...first,
      { role: 'assistant' as const, content: 'Voici le backlog.' },
      {
        role: 'applied' as const,
        operations: ['Créer la page de doc (DDI) : « Backlog »'],
        skipped: 0,
        summary: '1 page(s) de doc',
      },
    ]
    dispatchWorkspace(db, 'aiConversationSave', {
      id: ID,
      title: 'Backlog DDI ?',
      projectId: project.value.id,
      messages: longer,
    })

    const listed = dispatchWorkspace(db, 'aiConversationsList', {})
    expect(listed.ok && listed.value).toMatchObject([
      { id: ID, title: 'Backlog DDI ?', projectId: project.value.id, messageCount: 3 },
    ])
    const loaded = dispatchWorkspace(db, 'aiConversationGet', { id: ID })
    expect(loaded.ok && loaded.value.messages).toEqual(longer)

    // Le projet supprimé, la discussion reste, sans lien.
    dispatchWorkspace(db, 'projectDelete', { id: project.value.id })
    const orphan = dispatchWorkspace(db, 'aiConversationGet', { id: ID })
    expect(orphan.ok && orphan.value.projectId).toBeNull()

    expect(dispatchWorkspace(db, 'aiConversationDelete', { id: ID }).ok).toBe(true)
    expect(dispatchWorkspace(db, 'aiConversationGet', { id: ID })).toEqual({
      ok: false,
      error: 'not-found',
    })
  })

  it('titre une discussion par sa première question, sur une ligne et borné', () => {
    expect(conversationTitleOf([])).toBe('Discussion')
    expect(conversationTitleOf([{ role: 'user', content: 'Ligne 1\n\nligne 2' }])).toBe(
      'Ligne 1 ligne 2',
    )
    expect(conversationTitleOf([{ role: 'user', content: 'x'.repeat(300) }])).toHaveLength(120)
  })
})
