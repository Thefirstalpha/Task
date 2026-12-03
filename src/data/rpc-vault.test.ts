import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMethods } from './methods'
import { isRpcRequest, isServiceMessage, ServiceError } from './rpc'
import { resolveVaultDbPath, TaskVault } from './vault'

describe('TaskVault, methods & RPC helpers', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'task-datavault-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('ouvre le coffre, exécute createMethods et valide les messages RPC', async () => {
    const dbPath = resolveVaultDbPath(dir)
    expect(dbPath).toContain('task.sqlite')

    const vault = new TaskVault(dbPath, () => undefined)
    const methods = createMethods(vault)

    try {
      const opened = await methods.vaultOpen!.run({
        key: new Uint8Array(randomBytes(32)),
        create: true,
      })
      expect(opened).toEqual({ ok: true })

      expect(Object.keys(methods).length).toBeGreaterThan(20)
      const bundle = await methods.vaultExportBundle!.run(undefined)
      expect(bundle).toBeTruthy()
    } finally {
      expect(methods.vaultLock!.run(undefined)).toEqual({ ok: true })
    }

    expect(isRpcRequest(null)).toBe(false)
    expect(isServiceMessage(123)).toBe(false)
    expect(new ServiceError('VAULT_NOT_READY').code).toBe('VAULT_NOT_READY')
  })
})
