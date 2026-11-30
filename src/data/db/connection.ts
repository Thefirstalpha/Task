import Database from 'better-sqlite3-multiple-ciphers'

export type Db = Database.Database

export const DATABASE_KEY_BYTES = 32

export class CorruptDatabaseError extends Error {
  constructor() {
    super('Base endommagée')
    this.name = 'CorruptDatabaseError'
  }
}

export class WrongKeyError extends Error {
  constructor() {
    super('Clé refusée ou fichier illisible')
    this.name = 'WrongKeyError'
  }
}

function isNotADatabase(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'SQLITE_NOTADB'
}

function isCorruption(error: unknown): boolean {
  if (!(error instanceof Error) || !('code' in error) || typeof error.code !== 'string') {
    return false
  }
  return error.code.startsWith('SQLITE_CORRUPT') || error.code === 'SQLITE_NOTADB'
}

/**
 * Ouvre (ou crée) la base SQLite chiffrée au format SQLCipher 4 (clé brute 256 bits).
 */
export function openEncryptedDatabase(
  file: string,
  key: Uint8Array,
  { create, check = true }: { create: boolean; check?: boolean },
): Db {
  if (key.length !== DATABASE_KEY_BYTES) throw new Error('Longueur de clé invalide')
  const db = new Database(file, { fileMustExist: !create })
  try {
    db.pragma("cipher = 'sqlcipher'")
    db.pragma('legacy = 4')
    db.pragma(`key = "x'${Buffer.from(key).toString('hex')}'"`)
    try {
      db.prepare('SELECT count(*) FROM sqlite_schema').get()
    } catch (error) {
      if (isNotADatabase(error)) throw new WrongKeyError()
      throw error
    }
    db.pragma('journal_mode = WAL')
    db.pragma('synchronous = FULL')
    db.pragma('foreign_keys = ON')
    db.pragma('secure_delete = ON')
    db.pragma('temp_store = MEMORY')
    db.pragma('cache_size = -16384')
    if (check) assertHealthy(db)
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

export function assertHealthy(db: Db): void {
  let healthy: boolean
  try {
    healthy = checkDatabase(db)
  } catch (error) {
    if (isCorruption(error)) throw new CorruptDatabaseError()
    throw error
  }
  if (!healthy) throw new CorruptDatabaseError()
}

export function checkDatabase(db: Db, mode: 'quick' | 'full' = 'quick'): boolean {
  const result: unknown = db.pragma(mode === 'quick' ? 'quick_check' : 'integrity_check', {
    simple: true,
  })
  return result === 'ok'
}

export function closeDatabase(db: Db): void {
  if (!db.open) return
  try {
    db.pragma('wal_checkpoint(TRUNCATE)')
  } finally {
    db.close()
  }
}
