import { inflateRawSync } from 'node:zlib'
import { MAX_INGESTION_BYTES } from '@shared/ingestion/model'
import { decodeHtmlEntities } from './html-sanitize'

const LOCAL_HEADER_SIG = 0x04034b50
const CENTRAL_DIR_SIG = 0x02014b50
const EOCD_SIG = 0x06054b50
const MAX_XML_ENTRY_BYTES = 20 * 1024 * 1024

export interface ZipEntry {
  name: string
  compressionMethod: number
  compressedSize: number
  uncompressedSize: number
  localHeaderOffset: number
}

function findEndOfCentralDirectory(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65_557)
  for (let offset = buf.length - 22; offset >= minOffset; offset--) {
    if (buf.readUInt32LE(offset) === EOCD_SIG) {
      return offset
    }
  }
  return -1
}

export function readZipDirectory(buf: Buffer): ZipEntry[] {
  const eocdOffset = findEndOfCentralDirectory(buf)
  if (eocdOffset < 0) throw new Error('Archive DOCX invalide (EOCD absent)')

  const totalEntries = buf.readUInt16LE(eocdOffset + 10)
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16)
  const entries: ZipEntry[] = []

  let cursor = centralDirOffset
  for (let i = 0; i < totalEntries && cursor + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(cursor) !== CENTRAL_DIR_SIG) break
    const compressionMethod = buf.readUInt16LE(cursor + 10)
    const compressedSize = buf.readUInt32LE(cursor + 20)
    const uncompressedSize = buf.readUInt32LE(cursor + 24)
    const nameLength = buf.readUInt16LE(cursor + 28)
    const extraLength = buf.readUInt16LE(cursor + 30)
    const commentLength = buf.readUInt16LE(cursor + 32)
    const localHeaderOffset = buf.readUInt32LE(cursor + 42)
    const nameEnd = cursor + 46 + nameLength
    if (nameEnd > buf.length) break

    const name = buf.toString('utf8', cursor + 46, nameEnd)
    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    })
    cursor = nameEnd + extraLength + commentLength
  }
  return entries
}

export function extractZipEntryText(buf: Buffer, entry: ZipEntry): string | null {
  if (entry.uncompressedSize > MAX_XML_ENTRY_BYTES || entry.compressedSize > MAX_INGESTION_BYTES) {
    throw new Error('Entrée DOCX trop volumineuse')
  }
  const offset = entry.localHeaderOffset
  if (offset + 30 > buf.length || buf.readUInt32LE(offset) !== LOCAL_HEADER_SIG) {
    return null
  }
  const nameLength = buf.readUInt16LE(offset + 26)
  const extraLength = buf.readUInt16LE(offset + 28)
  const dataStart = offset + 30 + nameLength + extraLength
  const dataEnd = dataStart + entry.compressedSize
  if (dataEnd > buf.length) return null

  const slice = buf.subarray(dataStart, dataEnd)
  if (entry.compressionMethod === 0) {
    return slice.toString('utf8')
  }
  if (entry.compressionMethod === 8) {
    const inflated = inflateRawSync(slice, { maxOutputLength: MAX_XML_ENTRY_BYTES })
    return inflated.toString('utf8')
  }
  return null
}

function extractWordprocessingText(xml: string): string {
  // Supprime d'éventuelles déclarations DOCTYPE / ENTITY avant extraction texte purement lexicographique.
  const safeXml = xml.replace(/<!DOCTYPE[\s\S]*?>/gi, '')
  const paragraphs = safeXml.split(/<\/w:p>/i)
  const lines: string[] = []
  const tokenPattern = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>|<(w:tab|w:br|w:cr)\b[^>]*\/>/gi

  for (const para of paragraphs) {
    let text = ''
    tokenPattern.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = tokenPattern.exec(para)) !== null) {
      if (match[1] !== undefined) {
        text += decodeHtmlEntities(match[1])
      } else if (match[2]?.toLowerCase() === 'w:tab') {
        text += '\t'
      } else {
        text += '\n'
      }
    }
    const cleaned = text.trim()
    if (cleaned) lines.push(cleaned)
  }

  return lines.join('\n').trim()
}

/**
 * Extrait le texte d'un document `.docx` en décompressant uniquement les flux XML WordprocessingML
 * avec borne anti-zip-bomb et sans parser XML externe.
 */
export function parseDocxBytes(bytes: Uint8Array): string {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_INGESTION_BYTES) {
    throw new Error('Fichier DOCX hors limites')
  }
  const buf = Buffer.from(bytes)
  const entries = readZipDirectory(buf)
  const documentEntry = entries.find((entry) => entry.name === 'word/document.xml')
  if (!documentEntry) {
    throw new Error('Document Word invalide (word/document.xml introuvable)')
  }

  const sections: string[] = []
  const docXml = extractZipEntryText(buf, documentEntry)
  if (docXml) {
    const mainText = extractWordprocessingText(docXml)
    if (mainText) sections.push(mainText)
  }

  const headerFooterEntries = entries
    .filter((entry) => /^word\/(?:header|footer)\d*\.xml$/i.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of headerFooterEntries) {
    const xml = extractZipEntryText(buf, entry)
    if (!xml) continue
    const extra = extractWordprocessingText(xml)
    if (extra) sections.push(extra)
  }

  return sections.join('\n\n').trim()
}
