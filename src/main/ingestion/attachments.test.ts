import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  isValidStorageRef,
  readAttachmentImageDataUrl,
  readBoundedLocalFile,
  storeLocalAttachment,
} from './attachments'

describe('Ingestion attachments store', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'task-att-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('déduplique les copies locales par empreinte SHA-256 et bloque les traversées', async () => {
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])
    const first = await storeLocalAttachment(dir, 'capture.png', 'image/png', pngHeader)
    const second = await storeLocalAttachment(dir, 'autre-nom.png', 'image/png', pngHeader)

    expect(first.storageRef).toBe(second.storageRef)
    expect(first.isImage).toBe(true)
    expect(isValidStorageRef(first.storageRef)).toBe(true)
    expect(isValidStorageRef('../secret.txt')).toBe(false)

    const dataUrl = await readAttachmentImageDataUrl(dir, first.storageRef)
    expect(dataUrl).toMatch(/^data:image\/png;base64,/)
    expect(await readAttachmentImageDataUrl(dir, '../secret.png')).toBeNull()
  })

  it('lit un fichier local en mode borné et rejette un fichier vide', async () => {
    const file = join(dir, 'vide.txt')
    await writeFile(file, '')
    expect(readBoundedLocalFile(file)).toEqual({ ok: false, reason: 'empty' })

    const okFile = join(dir, 'ok.txt')
    await writeFile(okFile, 'Contenu test')
    const read = readBoundedLocalFile(okFile, 1024)
    expect(read.ok).toBe(true)
  })
})
