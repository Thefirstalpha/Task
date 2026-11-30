import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  closeDatabase,
  DATABASE_KEY_BYTES,
  openEncryptedDatabase,
  WrongKeyError,
} from './connection'
import { migrate } from './migrations'

describe('SQLCipher connection', () => {
  let directory: string
  let dbFile: string

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-sqlcipher-'))
    dbFile = join(directory, 'task.sqlite')
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  it('chiffre la base au repos et rejette une mauvaise clé', async () => {
    const key = randomBytes(DATABASE_KEY_BYTES)
    const db = openEncryptedDatabase(dbFile, key, { create: true })
    migrate(db)
    db.prepare(
      `INSERT INTO project (id, name, code, aliases_json, description, status, color, created_at, updated_at)
       VALUES (?, ?, ?, '[]', ?, 'active', '#dd2a80', '2026-11-25T10:00:00Z', '2026-11-25T10:00:00Z')`,
    ).run('019abcde-0000-7000-8000-000000000001', 'Projet Confidentiel', 'CONF', 'Secret défense')
    closeDatabase(db)

    const rawBytes = await readFile(dbFile)
    expect(rawBytes.includes('Projet Confidentiel')).toBe(false)
    expect(rawBytes.includes('Secret défense')).toBe(false)

    const wrongKey = randomBytes(DATABASE_KEY_BYTES)
    expect(() => openEncryptedDatabase(dbFile, wrongKey, { create: false })).toThrow(WrongKeyError)

    const reopened = openEncryptedDatabase(dbFile, key, { create: false })
    const row = reopened.prepare('SELECT name FROM project').get() as { name: string }
    expect(row.name).toBe('Projet Confidentiel')
    closeDatabase(reopened)
  })
})
