import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  assertHealthy,
  checkDatabase,
  closeDatabase,
  CorruptDatabaseError,
  openEncryptedDatabase,
  WrongKeyError,
  type Db,
} from './db/connection'
import { migrate, SchemaTooNewError } from './db/migrations'
import { ServiceError } from './rpc'
import type { ServiceLogger } from './server'

export class TaskVault {
  private db: Db | null = null

  constructor(
    private readonly dbFile: string,
    private readonly log: ServiceLogger,
  ) {}

  open(key: Uint8Array, create: boolean): void {
    if (this.db) return
    mkdirSync(dirname(this.dbFile), { recursive: true })
    let db: Db
    try {
      db = openEncryptedDatabase(this.dbFile, key, { create, check: true })
    } catch (error) {
      if (error instanceof WrongKeyError) throw new ServiceError('WRONG_KEY')
      if (error instanceof CorruptDatabaseError) throw new ServiceError('VAULT_CORRUPT')
      throw error
    }

    try {
      const migration = migrate(db)
      if (migration.from === 0) {
        const now = new Date().toISOString()
        const insertMeta = db.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)')
        insertMeta.run('vault_id', randomUUID())
        insertMeta.run('created_at', now)
      }
      this.db = db
      this.log('info', `Base SQLCipher ouverte (schéma v${migration.to}).`)
    } catch (error) {
      closeDatabase(db)
      if (error instanceof SchemaTooNewError) throw new ServiceError('TOO_NEW_SCHEMA')
      throw error
    }
  }

  requireDb(): Db {
    if (!this.db || !this.db.open) throw new ServiceError('VAULT_NOT_READY')
    return this.db
  }

  backupTo(targetPath: string): void {
    const db = this.requireDb()
    assertHealthy(db)
    if (!checkDatabase(db, 'full')) throw new ServiceError('VAULT_CORRUPT')
    mkdirSync(dirname(targetPath), { recursive: true })
    rmSync(targetPath, { force: true })
    const escaped = targetPath.replace(/'/g, "''")
    db.exec(`VACUUM INTO '${escaped}'`)
  }

  lock(): void {
    if (!this.db) return
    try {
      closeDatabase(this.db)
    } finally {
      this.db = null
    }
  }
}

export function resolveVaultDbPath(vaultDirectory: string): string {
  return join(vaultDirectory, 'task.sqlite')
}
