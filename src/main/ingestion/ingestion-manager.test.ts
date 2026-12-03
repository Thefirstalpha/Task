import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: {
    getFocusedWindow: () => undefined,
    getAllWindows: () => [],
  },
  clipboard: {
    read: () => Promise.resolve([]),
    readHTML: () => '',
    readText: () => 'Texte presse-papiers',
    readImage: () => ({ isEmpty: () => true, toPNG: () => Buffer.alloc(0) }),
  },
  dialog: {
    showOpenDialog: vi.fn(() => Promise.resolve({ canceled: true, filePaths: [] })),
    showSaveDialog: vi.fn(() => Promise.resolve({ canceled: true, filePath: undefined })),
  },
  shell: {
    openPath: vi.fn(() => Promise.resolve('')),
  },
}))

import { IngestionManager } from './ingestion-manager'

describe('IngestionManager', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'task-ingmgr-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('stageBytes, stageDroppedFile, stageClipboardPayload et gestion des doublons', async () => {
    const workspace = vi.fn(async (method: string) => {
      await Promise.resolve()
      if (method === 'sourceIngest') {
        return { ok: true, value: { id: 's1', duplicate: false } }
      }
      return { ok: true, value: null }
    })
    const parserHost = {
      parse: vi.fn(() =>
        Promise.resolve({
          kind: 'text',
          title: 'Note importée',
          senderOrAuthor: '',
          participants: [],
          occurredAt: '2026-12-03',
          rawText: 'Contenu test',
          externalRef: 'note.txt',
          attachments: [],
        }),
      ),
    }
    const mgr = new IngestionManager({
      userDataDir: dir,
      vault: {
        status: () => ({ state: 'ready', encrypted: true, backend: 'dpapi' }),
        ingestSource: vi.fn(() =>
          Promise.resolve({ ok: true, value: { id: 's1', duplicate: false } }),
        ),
        workspace,
      } as never,
      parserHost: parserHost as never,
    })

    const pick = await mgr.pickFiles()
    expect(pick).toEqual([{ ok: false, reason: 'cancelled' }])

    const staged = await mgr.stageBytes({
      fileName: 'note.txt',
      mimeType: 'text/plain',
      bytes: new TextEncoder().encode('Contenu test'),
    })
    expect(staged.ok).toBe(true)

    const unsupported = await mgr.stageBytes({
      fileName: 'bad.exe',
      mimeType: 'application/octet-stream',
      bytes: new TextEncoder().encode('x'),
    })
    expect(unsupported).toEqual({ ok: false, reason: 'invalid-file' })

    const filePath = join(dir, 'sample.md')
    await writeFile(filePath, '# Titre\nCorps', 'utf8')
    const dropped = await mgr.stageFilePath(filePath)
    expect(dropped.ok).toBe(true)

    const clip = await mgr.stageClipboardPayload({
      text: 'Texte collé',
      html: '<p>Texte collé</p>',
    })
    expect(clip.ok).toBe(true)

    const sysClip = await mgr.pasteFromSystemClipboard()
    expect(sysClip.ok).toBe(true)

    expect(await mgr.readImageDataUrl('../invalid')).toBeNull()
    expect(await mgr.openAttachment('../invalid')).toBe(false)
    expect(await mgr.exportAttachment('../invalid', 'a.txt')).toEqual({
      ok: false,
      reason: 'not-found',
    })
  })
})
