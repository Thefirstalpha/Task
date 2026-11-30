import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { BrowserWindow, dialog } from 'electron'
import type { IngestionStageOutcome } from '@shared/ingestion/model'
import type { BackupOutcome, ExportOutcome, VaultStatus } from '@shared/ipc'
import type { WorkspaceInput, WorkspaceMethod, WorkspaceOutput } from '@shared/workspace/api'
import type { WorkspaceResult } from '@shared/workspace/model'
import type { CreateIngestedSourceInput } from '../../data/workspace/sources'
import { DATABASE_KEY_BYTES } from '../../data/db/connection'
import type { DataServiceClient } from '../data/data-service'
import { writeFileAtomic } from '../fs/atomic-write'
import { logger } from '../logger'
import type { SecureStorage } from './secure-storage'

/**
 * Gestionnaire de coffre côté main :
 * génère la clé aléatoire 256 bits et l'enveloppe via DPAPI (`safeStorage`) pour
 * déverrouiller automatiquement la base SQLCipher dans la session Windows.
 */
export class VaultManager {
  private readonly keyFile: string
  private readonly dbFile: string
  private statusValue: VaultStatus

  constructor(
    private readonly dataService: DataServiceClient,
    private readonly secureStorage: SecureStorage,
    private readonly vaultDirectory: string,
  ) {
    this.keyFile = join(vaultDirectory, 'vault.key')
    this.dbFile = join(vaultDirectory, 'task.sqlite')
    this.statusValue = {
      state: 'error',
      encrypted: true,
      backend: secureStorage.backend(),
    }
  }

  status(): VaultStatus {
    return this.statusValue
  }

  async unlockAtStartup(): Promise<VaultStatus> {
    if (!this.secureStorage.isAvailable()) {
      logger.error('Chiffrement système (DPAPI / trousseau) indisponible.')
      this.statusValue = { state: 'error', encrypted: false, backend: 'fallback' }
      return this.statusValue
    }

    await mkdir(this.vaultDirectory, { recursive: true })
    const keyExists = existsSync(this.keyFile)
    const dbExists = existsSync(this.dbFile)

    let rawKey: Uint8Array
    let createDb = !dbExists

    if (keyExists) {
      const blob = await readFile(this.keyFile)
      const hex = this.secureStorage.decrypt(blob)
      rawKey = Uint8Array.from(Buffer.from(hex, 'hex'))
      if (rawKey.length !== DATABASE_KEY_BYTES) {
        throw new Error('Clé enveloppée invalide')
      }
    } else {
      if (dbExists) {
        logger.error('Base SQLite présente sans fichier de clé : démarrage refusé.')
        this.statusValue = {
          state: 'error',
          encrypted: true,
          backend: this.secureStorage.backend(),
        }
        return this.statusValue
      }
      rawKey = randomBytes(DATABASE_KEY_BYTES)
      const encrypted = this.secureStorage.encrypt(Buffer.from(rawKey).toString('hex'))
      const tmp = `${this.keyFile}.tmp`
      await writeFile(tmp, encrypted, { mode: 0o600 })
      await rename(tmp, this.keyFile)
      createDb = true
    }

    await this.dataService.call('vaultOpen', { key: rawKey, create: createDb })
    this.statusValue = {
      state: 'ready',
      encrypted: true,
      backend: this.secureStorage.backend(),
    }
    return this.statusValue
  }

  async workspace<M extends WorkspaceMethod>(
    method: M,
    input: WorkspaceInput<M>,
  ): Promise<WorkspaceResult<WorkspaceOutput<M>>> {
    if (this.statusValue.state !== 'ready') {
      return { ok: false, error: 'vault-unavailable' }
    }
    const rpcMethod = `workspace:${method}` as const
    const call = this.dataService.call.bind(this.dataService) as unknown as (
      m: typeof rpcMethod,
      params: WorkspaceInput<M>,
    ) => Promise<WorkspaceResult<WorkspaceOutput<M>>>
    return call(rpcMethod, input)
  }

  async ingestSource(input: CreateIngestedSourceInput): Promise<IngestionStageOutcome> {
    if (this.statusValue.state !== 'ready') {
      return { ok: false, reason: 'vault-unavailable' }
    }
    const result = await this.dataService.call('sourceIngest', input)
    return {
      ok: true,
      sourceId: result.sourceId,
      duplicateOfId: result.duplicateOfId,
    }
  }

  async exportJson(): Promise<ExportOutcome> {
    if (this.statusValue.state !== 'ready') return { ok: false, reason: 'unavailable' }
    const owner = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options = {
      title: 'Exporter toutes les données (JSON)',
      defaultPath: `task-export-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    }
    const { canceled, filePath } = owner
      ? await dialog.showSaveDialog(owner, options)
      : await dialog.showSaveDialog(options)
    if (canceled || !filePath) return { ok: false, reason: 'cancelled' }

    const bundle = await this.dataService.call('vaultExportBundle')
    await writeFileAtomic(filePath, `${JSON.stringify(bundle, null, 2)}\n`)
    const itemCount =
      bundle.projects.length +
      bundle.topics.length +
      bundle.events.length +
      bundle.notes.length +
      bundle.tasks.length
    return { ok: true, filePath, itemCount }
  }

  async exportMarkdown(): Promise<ExportOutcome> {
    if (this.statusValue.state !== 'ready') return { ok: false, reason: 'unavailable' }
    const owner = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options = {
      title: 'Exporter les projets, notes et tâches (Markdown)',
      defaultPath: `task-export-${new Date().toISOString().slice(0, 10)}.md`,
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    }
    const { canceled, filePath } = owner
      ? await dialog.showSaveDialog(owner, options)
      : await dialog.showSaveDialog(options)
    if (canceled || !filePath) return { ok: false, reason: 'cancelled' }

    const { markdown, itemCount } = await this.dataService.call('vaultExportMarkdown')
    await writeFileAtomic(filePath, markdown)
    return { ok: true, filePath, itemCount }
  }

  async backupDatabase(): Promise<BackupOutcome> {
    if (this.statusValue.state !== 'ready') return { ok: false, reason: 'unavailable' }
    const owner = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options = {
      title: 'Sauvegarder la base chiffrée',
      defaultPath: `task-backup-${new Date().toISOString().slice(0, 10)}.sqlite`,
      filters: [{ name: 'Base SQLCipher', extensions: ['sqlite'] }],
    }
    const { canceled, filePath } = owner
      ? await dialog.showSaveDialog(owner, options)
      : await dialog.showSaveDialog(options)
    if (canceled || !filePath) return { ok: false, reason: 'cancelled' }

    await this.dataService.call('vaultBackupTo', { targetPath: filePath })
    return { ok: true, filePath }
  }
}
