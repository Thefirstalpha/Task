import { createHash } from 'node:crypto'
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { BrowserWindow, dialog, shell } from 'electron'
import type { AttachmentExportOutcome } from '@shared/ipc'
import { MAX_INGESTION_BYTES } from '@shared/ingestion/model'
import { writeFileAtomic } from '../fs/atomic-write'

const STORAGE_REF_PATTERN = /^[0-9a-f]{64}\.[a-z0-9]{1,8}$/
const SAFE_OPEN_EXTENSIONS = new Set([
  '.msg',
  '.eml',
  '.pdf',
  '.docx',
  '.pptx',
  '.txt',
  '.md',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.csv',
])
const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}
const MAX_IMAGE_PREVIEW_BYTES = 16 * 1024 * 1024

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export function resolveSafeExtension(filename: string, mimeType: string): string {
  const ext = extname(filename).toLowerCase()
  if (SAFE_OPEN_EXTENSIONS.has(ext) || ext === '.json') return ext
  if (mimeType === 'application/pdf') return '.pdf'
  if (mimeType === 'message/rfc822') return '.eml'
  if (mimeType === 'application/vnd.ms-outlook') return '.msg'
  if (mimeType === 'image/png') return '.png'
  if (mimeType === 'image/jpeg') return '.jpg'
  if (mimeType === 'image/webp') return '.webp'
  if (mimeType === 'image/gif') return '.gif'
  if (mimeType === 'text/plain') return '.txt'
  if (mimeType === 'text/markdown') return '.md'
  return '.bin'
}

export function isValidStorageRef(storageRef: string): boolean {
  return STORAGE_REF_PATTERN.test(storageRef)
}

export async function storeLocalAttachment(
  attachmentsDir: string,
  filename: string,
  mimeType: string,
  bytes: Uint8Array,
): Promise<{ sha256: string; storageRef: string; isImage: boolean }> {
  await mkdir(attachmentsDir, { recursive: true })
  const sha256 = sha256Hex(bytes)
  const ext = resolveSafeExtension(filename, mimeType)
  const storageRef = `${sha256}${ext}`
  const target = join(attachmentsDir, storageRef)

  if (!existsSync(target)) {
    try {
      await writeFile(target, bytes, { flag: 'wx', mode: 0o600 })
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
        throw error
      }
    }
  }

  const isImage = ext in IMAGE_MIME_BY_EXT || mimeType.startsWith('image/')
  return { sha256, storageRef, isImage }
}

export async function readAttachmentImageDataUrl(
  attachmentsDir: string,
  storageRef: string,
): Promise<string | null> {
  if (!isValidStorageRef(storageRef)) return null
  const ext = extname(storageRef).toLowerCase()
  const mime = IMAGE_MIME_BY_EXT[ext]
  if (!mime) return null

  const fullPath = join(attachmentsDir, storageRef)
  if (!existsSync(fullPath)) return null
  const bytes = await readFile(fullPath)
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_PREVIEW_BYTES) return null
  return `data:${mime};base64,${bytes.toString('base64')}`
}

export async function openLocalAttachment(
  attachmentsDir: string,
  storageRef: string,
): Promise<boolean> {
  if (!isValidStorageRef(storageRef)) return false
  const ext = extname(storageRef).toLowerCase()
  if (!SAFE_OPEN_EXTENSIONS.has(ext)) return false

  const fullPath = join(attachmentsDir, storageRef)
  if (!existsSync(fullPath)) return false
  const errorMessage = await shell.openPath(fullPath)
  return errorMessage === ''
}

export async function exportLocalAttachment(
  attachmentsDir: string,
  storageRef: string,
  suggestedName: string,
): Promise<AttachmentExportOutcome> {
  if (!isValidStorageRef(storageRef)) return { ok: false, reason: 'not-found' }
  const fullPath = join(attachmentsDir, storageRef)
  if (!existsSync(fullPath)) return { ok: false, reason: 'not-found' }

  const sanitizedName = suggestedName.replace(/[/\\:*?"<>|\0]/g, '_').trim() || storageRef
  const owner = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const options = {
    title: 'Exporter la pièce jointe locale',
    defaultPath: sanitizedName,
  }
  const { canceled, filePath } = owner
    ? await dialog.showSaveDialog(owner, options)
    : await dialog.showSaveDialog(options)
  if (canceled || !filePath) return { ok: false, reason: 'cancelled' }

  const bytes = await readFile(fullPath)
  await writeFileAtomic(filePath, bytes)
  return { ok: true, filePath }
}

/**
 * Lecture bornée sur descripteur unique (anti-TOCTOU) depuis un fichier local déposé ou choisi.
 */
export function readBoundedLocalFile(
  filePath: string,
  maxBytes: number = MAX_INGESTION_BYTES,
): { ok: true; bytes: Uint8Array } | { ok: false; reason: 'invalid-file' | 'too-large' | 'empty' } {
  let fd: number | null = null
  try {
    fd = openSync(filePath, 'r')
    const stat = fstatSync(fd)
    if (!stat.isFile()) return { ok: false, reason: 'invalid-file' }
    if (stat.size === 0) return { ok: false, reason: 'empty' }
    if (stat.size > maxBytes) return { ok: false, reason: 'too-large' }

    const buffer = Buffer.allocUnsafe(stat.size)
    let offset = 0
    while (offset < stat.size) {
      const read = readSync(fd, buffer, offset, stat.size - offset, offset)
      if (read === 0) break
      offset += read
    }
    return { ok: true, bytes: new Uint8Array(buffer.subarray(0, offset)) }
  } catch {
    return { ok: false, reason: 'invalid-file' }
  } finally {
    if (fd !== null) {
      try {
        closeSync(fd)
      } catch {
        // Descripteur déjà fermé.
      }
    }
  }
}

export function ensureAttachmentsDir(attachmentsDir: string): void {
  mkdirSync(attachmentsDir, { recursive: true })
}
