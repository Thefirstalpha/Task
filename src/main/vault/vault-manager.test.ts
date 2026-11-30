import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resolveVaultDbPath, TaskVault } from '../../data/vault'
import type { DataServiceClient } from '../data/data-service'
import type { SecureStorage } from './secure-storage'
import { VaultManager } from './vault-manager'

function createFakeStorage(available = true): SecureStorage {
  return {
    isAvailable: () => available,
    backend: () => (available ? 'dpapi' : 'fallback'),
    encrypt: (plain) => Buffer.from(`enc:${plain}`, 'utf8'),
    decrypt: (blob) => {
      const text = blob.toString('utf8')
      if (!text.startsWith('enc:')) throw new Error('Invalid cipher')
      return text.slice(4)
    },
  }
}

describe('VaultManager', () => {
  let directory: string

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-vault-'))
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  it('génère et enveloppe la clé au premier lancement puis rouvre sans mot de passe', async () => {
    const storage = createFakeStorage(true)
    const vault1 = new TaskVault(resolveVaultDbPath(directory), () => undefined)
    const fakeClient1 = {
      call: (_method: string, params?: { key: Uint8Array; create: boolean }) => {
        if (params) vault1.open(params.key, params.create)
        return Promise.resolve({ ok: true })
      },
    } as unknown as DataServiceClient

    const manager1 = new VaultManager(fakeClient1, storage, directory)
    const status1 = await manager1.unlockAtStartup()
    expect(status1).toEqual({ state: 'ready', encrypted: true, backend: 'dpapi' })
    vault1.lock()

    const vault2 = new TaskVault(resolveVaultDbPath(directory), () => undefined)
    const fakeClient2 = {
      call: (_method: string, params?: { key: Uint8Array; create: boolean }) => {
        if (params) vault2.open(params.key, params.create)
        return Promise.resolve({ ok: true })
      },
    } as unknown as DataServiceClient

    const manager2 = new VaultManager(fakeClient2, storage, directory)
    const status2 = await manager2.unlockAtStartup()
    expect(status2).toEqual({ state: 'ready', encrypted: true, backend: 'dpapi' })
    vault2.lock()
  })

  it('refuse de démarrer si safeStorage est indisponible', async () => {
    const fakeClient = {} as DataServiceClient
    const manager = new VaultManager(fakeClient, createFakeStorage(false), directory)
    const status = await manager.unlockAtStartup()
    expect(status).toEqual({ state: 'error', encrypted: false, backend: 'fallback' })
  })
})
