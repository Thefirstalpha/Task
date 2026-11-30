import { basename, extname, join } from 'node:path'
import { BrowserWindow, clipboard, dialog } from 'electron'
import {
  INGESTION_EXTENSIONS,
  MAX_INGESTION_BYTES,
  type IngestionStageOutcome,
} from '@shared/ingestion/model'
import type { AttachmentExportOutcome } from '@shared/ipc'
import type { CreateIngestedAttachmentInput } from '../../data/workspace/sources'
import { inferMimeFromFilename, isSupportedIngestionExtension } from '../../ingestion/parse'
import { logger } from '../logger'
import type { VaultManager } from '../vault/vault-manager'
import {
  exportLocalAttachment,
  openLocalAttachment,
  readAttachmentImageDataUrl,
  readBoundedLocalFile,
  sha256Hex,
  storeLocalAttachment,
} from './attachments'
import { type IngestionParserHost, ParserParseError } from './parser-host'

interface IngestionDependencies {
  userDataDir: string
  vault: VaultManager
  parserHost: IngestionParserHost
}

export class IngestionManager {
  private readonly attachmentsDir: string
  private readonly vault: VaultManager
  private readonly parserHost: IngestionParserHost

  constructor({ userDataDir, vault, parserHost }: IngestionDependencies) {
    this.attachmentsDir = join(userDataDir, 'attachments')
    this.vault = vault
    this.parserHost = parserHost
  }

  async pickFiles(): Promise<IngestionStageOutcome[]> {
    if (this.vault.status().state !== 'ready') {
      return [{ ok: false, reason: 'vault-unavailable' }]
    }
    const owner = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const options: Electron.OpenDialogOptions = {
      title: 'Importer des e-mails, documents ou images',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Sources prises en charge',
          extensions: INGESTION_EXTENSIONS.map((ext) => ext.slice(1)),
        },
      ],
    }
    const { canceled, filePaths } = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options)

    if (canceled || filePaths.length === 0) {
      return [{ ok: false, reason: 'cancelled' }]
    }

    const outcomes: IngestionStageOutcome[] = []
    for (const filePath of filePaths) {
      outcomes.push(await this.stageFilePath(filePath))
    }
    return outcomes
  }

  async stageFilePath(filePath: string): Promise<IngestionStageOutcome> {
    if (this.vault.status().state !== 'ready') {
      return { ok: false, reason: 'vault-unavailable' }
    }
    const fileName = basename(filePath)
    if (!isSupportedIngestionExtension(fileName)) {
      return { ok: false, reason: 'invalid-file' }
    }
    const read = readBoundedLocalFile(filePath, MAX_INGESTION_BYTES)
    if (!read.ok) {
      return { ok: false, reason: read.reason }
    }
    return this.stageBytes({
      fileName,
      mimeType: inferMimeFromFilename(fileName),
      bytes: read.bytes,
    })
  }

  async stageBytes({
    fileName,
    mimeType,
    bytes,
  }: {
    fileName: string
    mimeType: string
    bytes: Uint8Array
  }): Promise<IngestionStageOutcome> {
    if (this.vault.status().state !== 'ready') {
      return { ok: false, reason: 'vault-unavailable' }
    }
    if (!isSupportedIngestionExtension(fileName)) {
      return { ok: false, reason: 'invalid-file' }
    }
    if (bytes.byteLength === 0) return { ok: false, reason: 'empty' }
    if (bytes.byteLength > MAX_INGESTION_BYTES) return { ok: false, reason: 'too-large' }

    const resolvedMime = inferMimeFromFilename(fileName, mimeType)

    try {
      const parsed = await this.parserHost.parse({
        kind: 'parse-file',
        fileName,
        mimeType: resolvedMime,
        bytes,
      })

      const ext = extname(fileName).toLowerCase()
      const storedAttachments = await this.storeAllAttachments(
        parsed.attachments,
        ext === '.msg' || ext === '.eml'
          ? { filename: fileName, mimeType: resolvedMime, bytes }
          : null,
      )
      const contentHash = sha256Hex(bytes)

      return await this.vault.ingestSource({
        kind: parsed.kind,
        title: parsed.title,
        senderOrAuthor: parsed.senderOrAuthor,
        participants: parsed.participants,
        occurredAt: parsed.occurredAt,
        rawText: parsed.rawText,
        contentHash,
        externalRef: parsed.externalRef,
        attachments: storedAttachments,
      })
    } catch (error) {
      if (error instanceof ParserParseError) {
        return { ok: false, reason: error.reason }
      }
      logger.error('Erreur lors de l’ingestion de fichier', error)
      return { ok: false, reason: 'parse-failed' }
    }
  }

  async stageClipboardPayload(input: {
    text?: string
    html?: string
    imageBytes?: Uint8Array
    imageMimeType?: string
    titleHint?: string
  }): Promise<IngestionStageOutcome> {
    if (this.vault.status().state !== 'ready') {
      return { ok: false, reason: 'vault-unavailable' }
    }
    if (input.imageBytes && input.imageBytes.byteLength > MAX_INGESTION_BYTES) {
      return { ok: false, reason: 'too-large' }
    }

    try {
      const parsed = await this.parserHost.parse({
        kind: 'parse-clipboard',
        text: input.text,
        html: input.html,
        imageBytes: input.imageBytes,
        imageMimeType: input.imageMimeType,
        titleHint: input.titleHint,
      })

      const storedAttachments = await this.storeAllAttachments(parsed.attachments, null)
      const contentHash = input.imageBytes
        ? sha256Hex(input.imageBytes)
        : sha256Hex(Buffer.from(`${parsed.kind}\0${parsed.rawText.trim()}`, 'utf8'))

      return await this.vault.ingestSource({
        kind: parsed.kind,
        title: parsed.title,
        senderOrAuthor: parsed.senderOrAuthor,
        participants: parsed.participants,
        occurredAt: parsed.occurredAt,
        rawText: parsed.rawText,
        contentHash,
        externalRef: parsed.externalRef,
        attachments: storedAttachments,
      })
    } catch (error) {
      if (error instanceof ParserParseError) {
        return { ok: false, reason: error.reason }
      }
      logger.error('Erreur lors de l’ingestion du presse-papiers', error)
      return { ok: false, reason: 'parse-failed' }
    }
  }

  async pasteFromSystemClipboard(): Promise<IngestionStageOutcome> {
    if (this.vault.status().state !== 'ready') {
      return { ok: false, reason: 'vault-unavailable' }
    }

    const items = await clipboard.read()
    for (const item of items) {
      const imageMime = item.types.find((type) =>
        ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(type),
      )
      if (imageMime) {
        const blob = await item.getType(imageMime)
        if (blob instanceof Blob) {
          const bytes = new Uint8Array(await blob.arrayBuffer())
          if (bytes.byteLength > 0) {
            return this.stageClipboardPayload({
              imageBytes: bytes,
              imageMimeType: imageMime,
            })
          }
        }
      }
    }

    let html = ''
    let text = ''
    for (const item of items) {
      if (!html && item.types.includes('text/html')) {
        const blob = await item.getType('text/html')
        html = await blob.text()
      }
      if (!text && item.types.includes('text/plain')) {
        const blob = await item.getType('text/plain')
        text = await blob.text()
      }
    }
    if (!text) {
      text = await clipboard.readText()
    }
    if (!html.trim() && !text.trim()) {
      return { ok: false, reason: 'empty' }
    }
    return this.stageClipboardPayload({ html, text })
  }

  readImageDataUrl(storageRef: string): Promise<string | null> {
    return readAttachmentImageDataUrl(this.attachmentsDir, storageRef)
  }

  openAttachment(storageRef: string): Promise<boolean> {
    return openLocalAttachment(this.attachmentsDir, storageRef)
  }

  exportAttachment(storageRef: string, filename: string): Promise<AttachmentExportOutcome> {
    return exportLocalAttachment(this.attachmentsDir, storageRef, filename)
  }

  private async storeAllAttachments(
    attachments: { filename: string; mimeType: string; bytes: Uint8Array; extractedText: string }[],
    originalEmailFile: { filename: string; mimeType: string; bytes: Uint8Array } | null,
  ): Promise<CreateIngestedAttachmentInput[]> {
    const out: CreateIngestedAttachmentInput[] = []
    const seen = new Set<string>()

    if (originalEmailFile) {
      const stored = await storeLocalAttachment(
        this.attachmentsDir,
        originalEmailFile.filename,
        originalEmailFile.mimeType,
        originalEmailFile.bytes,
      )
      seen.add(stored.storageRef)
      out.push({
        filename: originalEmailFile.filename.slice(0, 255),
        mimeType: originalEmailFile.mimeType.slice(0, 120),
        sizeBytes: originalEmailFile.bytes.byteLength,
        sha256: stored.sha256,
        extractedText: '',
        storageRef: stored.storageRef,
        isImage: stored.isImage,
      })
    }

    for (const att of attachments) {
      if (att.bytes.byteLength === 0) continue
      const stored = await storeLocalAttachment(
        this.attachmentsDir,
        att.filename,
        att.mimeType,
        att.bytes,
      )
      if (seen.has(stored.storageRef)) continue
      seen.add(stored.storageRef)
      out.push({
        filename: att.filename.slice(0, 255),
        mimeType: att.mimeType.slice(0, 120),
        sizeBytes: att.bytes.byteLength,
        sha256: stored.sha256,
        extractedText: att.extractedText,
        storageRef: stored.storageRef,
        isImage: stored.isImage,
      })
    }

    return out
  }
}
