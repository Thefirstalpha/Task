import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  closeDatabase,
  DATABASE_KEY_BYTES,
  openEncryptedDatabase,
  type Db,
} from '../../data/db/connection'
import { migrate } from '../../data/db/migrations'
import { dispatchWorkspace } from '../../data/workspace/dispatch'
import { seedDemoWorkspace } from './seed-demo'

describe('seedDemoWorkspace', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-seed-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  it('peuple les axes, projets, notes, tâches et faits de démo de façon idempotente', async () => {
    const fakeVault = {
      status: () => ({ state: 'ready' as const, encrypted: true, backend: 'dpapi' as const }),
      workspace: async (method: string, input: unknown) => {
        await Promise.resolve()
        return dispatchWorkspace(db, method as never, input as never)
      },
    }

    await seedDemoWorkspace(fakeVault as never)

    const overview = dispatchWorkspace(db, 'workspaceOverview', {})
    expect(overview.ok).toBe(true)
    if (overview.ok) {
      expect(overview.value.activeProjectCount).toBeGreaterThanOrEqual(3)
      expect(overview.value.openTaskCount).toBeGreaterThan(5)
    }

    // Deuxième exécution : idempotente, ne duplique pas
    await seedDemoWorkspace(fakeVault as never)
    const projects = dispatchWorkspace(db, 'projectsList', { includeArchived: true })
    expect(projects.ok && projects.value.length).toBe(10)
  })
})
