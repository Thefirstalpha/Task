import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { WORK_CONTEXT_MAX_CHARS } from '@shared/work-context'
import { WORKSPACE_INPUTS } from '@shared/workspace/schemas'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'

describe('contexte de travail (données)', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-workctx-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  it('est vide tant qu’il n’a pas été enregistré, puis conserve une seule version', () => {
    expect(dispatchWorkspace(db, 'workContextGet', {})).toEqual({
      ok: true,
      value: { contentMarkdown: '', updatedAt: null },
    })

    const first = dispatchWorkspace(db, 'workContextSave', {
      contentMarkdown: '## Mon rôle\nArchitecte réseau',
    })
    expect(first.ok && first.value.updatedAt).toBeTruthy()
    dispatchWorkspace(db, 'workContextSave', { contentMarkdown: '## Mon rôle\nChef de projet' })

    const saved = dispatchWorkspace(db, 'workContextGet', {})
    expect(saved.ok && saved.value.contentMarkdown).toBe('## Mon rôle\nChef de projet')
    expect(db.prepare('SELECT COUNT(*) AS n FROM work_context').get()).toEqual({ n: 1 })
  })

  it('refuse un document au-delà de la taille transmise à l’IA', () => {
    const schema = WORKSPACE_INPUTS.workContextSave
    expect(schema.safeParse({ contentMarkdown: 'a'.repeat(WORK_CONTEXT_MAX_CHARS) }).success).toBe(
      true,
    )
    expect(
      schema.safeParse({ contentMarkdown: 'a'.repeat(WORK_CONTEXT_MAX_CHARS + 1) }).success,
    ).toBe(false)
  })
})
