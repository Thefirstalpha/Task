import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const safeStorageMock = vi.hoisted(() => ({
  isEncryptionAvailable: vi.fn(() => true),
  getSelectedStorageBackend: vi.fn(() => 'gnome_libsecret'),
  encryptString: vi.fn((s: string) => Buffer.from(s, 'utf8')),
  decryptString: vi.fn((b: Buffer) => b.toString('utf8')),
}))

const dialogMock = vi.hoisted(() => ({
  showSaveDialog: vi.fn(() => Promise.resolve({ canceled: false, filePath: '' })),
}))

vi.mock('electron', () => ({
  safeStorage: safeStorageMock,
  BrowserWindow: {
    getFocusedWindow: vi.fn(() => null),
    getAllWindows: vi.fn(() => []),
  },
  dialog: dialogMock,
}))

import { electronSecureStorage, type SecureStorage } from './secure-storage'
import { VaultManager } from './vault-manager'

describe('electronSecureStorage', () => {
  it('chiffre, déchiffre et détecte le backend', () => {
    const s = electronSecureStorage()
    expect(s.isAvailable()).toBe(true)
    expect(['dpapi', 'keychain', 'fallback']).toContain(s.backend())
    const enc = s.encrypt('secret')
    expect(s.decrypt(enc)).toBe('secret')

    safeStorageMock.isEncryptionAvailable.mockReturnValueOnce(false)
    expect(s.isAvailable()).toBe(false)
    safeStorageMock.isEncryptionAvailable.mockReturnValueOnce(false)
    expect(s.backend()).toBe('fallback')
  })
})

describe('VaultManager', () => {
  let dir: string
  let secure: SecureStorage
  let callMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'task-vault-test-'))
    secure = {
      isAvailable: () => true,
      backend: () => 'dpapi',
      encrypt: (p) => Buffer.from(p, 'utf8'),
      decrypt: (b) => b.toString('utf8'),
    }
    callMock = vi.fn(async (method: string) => {
      await Promise.resolve()
      if (method === 'sourceIngest') return { sourceId: 's1', duplicateOfId: null }
      if (method === 'vaultExportBundle') {
        return { projects: [1], topics: [], events: [], notes: [1, 2], tasks: [] }
      }
      if (method === 'vaultExportMarkdown') return { markdown: '# Export\n', itemCount: 3 }
      return { ok: true, data: [] }
    })
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
    vi.clearAllMocks()
  })

  it('refuse le démarrage si secureStorage est indisponible ou si la DB existe sans clé', async () => {
    const unavailable: SecureStorage = { ...secure, isAvailable: () => false }
    const vm1 = new VaultManager({ call: callMock } as never, unavailable, dir)
    expect(await vm1.unlockAtStartup()).toEqual({
      state: 'error',
      encrypted: false,
      backend: 'fallback',
    })
    expect(await vm1.workspace('projectsList', { includeArchived: false })).toEqual({
      ok: false,
      error: 'vault-unavailable',
    })
    expect(await vm1.ingestSource({} as never)).toEqual({
      ok: false,
      reason: 'vault-unavailable',
    })
    expect(await vm1.exportJson()).toEqual({ ok: false, reason: 'unavailable' })
    expect(await vm1.exportMarkdown()).toEqual({ ok: false, reason: 'unavailable' })
    expect(await vm1.backupDatabase()).toEqual({ ok: false, reason: 'unavailable' })

    writeFileSync(join(dir, 'task.sqlite'), 'stub')
    const vm2 = new VaultManager({ call: callMock } as never, secure, dir)
    expect(await vm2.unlockAtStartup()).toEqual({
      state: 'error',
      encrypted: true,
      backend: 'dpapi',
    })
  })

  it('crée une clé neuve, déverrouille, puis réutilise la clé existante', async () => {
    const vm = new VaultManager({ call: callMock } as never, secure, dir)
    const status = await vm.unlockAtStartup()
    expect(status).toEqual({ state: 'ready', encrypted: true, backend: 'dpapi' })
    expect(vm.status()).toEqual(status)
    expect(callMock).toHaveBeenCalledWith('vaultOpen', expect.objectContaining({ create: true }))

    // Second startup reuses existing vault.key and task.sqlite
    writeFileSync(join(dir, 'task.sqlite'), 'stub')
    const vm2 = new VaultManager({ call: callMock } as never, secure, dir)
    await vm2.unlockAtStartup()
    expect(callMock).toHaveBeenLastCalledWith(
      'vaultOpen',
      expect.objectContaining({ create: false }),
    )

    // Invalid key throws
    writeFileSync(join(dir, 'vault.key'), Buffer.from('abcd', 'utf8'))
    const vm3 = new VaultManager({ call: callMock } as never, secure, dir)
    await expect(vm3.unlockAtStartup()).rejects.toThrow(/invalide/i)
  })

  it('délègue workspace, ingestSource, exportJson, exportMarkdown et backupDatabase', async () => {
    const vm = new VaultManager({ call: callMock } as never, secure, dir)
    await vm.unlockAtStartup()

    await vm.workspace('projectsList', { includeArchived: false })
    expect(callMock).toHaveBeenCalledWith('workspace:projectsList', { includeArchived: false })

    const ing = await vm.ingestSource({ kind: 'paste' } as never)
    expect(ing).toEqual({ ok: true, sourceId: 's1', duplicateOfId: null })

    // Cancelled dialogs
    dialogMock.showSaveDialog.mockResolvedValue({ canceled: true, filePath: '' })
    expect(await vm.exportJson()).toEqual({ ok: false, reason: 'cancelled' })
    expect(await vm.exportMarkdown()).toEqual({ ok: false, reason: 'cancelled' })
    expect(await vm.backupDatabase()).toEqual({ ok: false, reason: 'cancelled' })

    // Confirmed exports & backup
    const jsonPath = join(dir, 'out.json')
    dialogMock.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: jsonPath })
    expect(await vm.exportJson()).toEqual({ ok: true, filePath: jsonPath, itemCount: 3 })
    expect(readFileSync(jsonPath, 'utf8')).toContain('"projects"')

    const mdPath = join(dir, 'out.md')
    dialogMock.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: mdPath })
    expect(await vm.exportMarkdown()).toEqual({ ok: true, filePath: mdPath, itemCount: 3 })
    expect(readFileSync(mdPath, 'utf8')).toBe('# Export\n')

    const bakPath = join(dir, 'out.sqlite')
    dialogMock.showSaveDialog.mockResolvedValueOnce({ canceled: false, filePath: bakPath })
    expect(await vm.backupDatabase()).toEqual({ ok: true, filePath: bakPath })
    expect(callMock).toHaveBeenCalledWith('vaultBackupTo', { targetPath: bakPath })
  })
})
