import { extname } from 'node:path'
import { todayIsoDate } from '@shared/dates'
import {
  INGESTION_EXTENSIONS,
  MAX_INGESTION_BYTES,
  type ParsedAttachment,
  type ParsedIngestionResult,
} from '@shared/ingestion/model'
import { parseDocxBytes } from './docx'
import { parseCsvBytes, parseXlsxBytes } from './spreadsheet'
import { parseEmlBytes, parseEmailDateToIso, parseParticipants } from './eml'
import {
  deriveTitleFromText,
  detectSourceKindFromText,
  htmlToStructuredText,
} from './html-sanitize'
import { parseMsgBytes } from './msg'
import { parsePdfBytes } from './pdf'
import { parsePptxBytes } from './presentation'
import type { ParserRequestPayload } from './protocol'

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif'])

export function inferMimeFromFilename(
  filename: string,
  fallback = 'application/octet-stream',
): string {
  const ext = extname(filename).toLowerCase()
  switch (ext) {
    case '.msg':
      return 'application/vnd.ms-outlook'
    case '.eml':
      return 'message/rfc822'
    case '.pdf':
      return 'application/pdf'
    case '.docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    case '.xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    case '.pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    case '.csv':
      return 'text/csv'
    case '.txt':
      return 'text/plain'
    case '.md':
      return 'text/markdown'
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    default:
      return fallback
  }
}

export function isSupportedIngestionExtension(filename: string): boolean {
  const ext = extname(filename).toLowerCase()
  return (INGESTION_EXTENSIONS as readonly string[]).includes(ext)
}

async function extractAttachmentText(att: ParsedAttachment, depth: number): Promise<string> {
  if (depth > 1 || att.bytes.byteLength === 0 || att.bytes.byteLength > MAX_INGESTION_BYTES) {
    return ''
  }
  const ext = extname(att.filename).toLowerCase()
  try {
    if (
      ext === '.txt' ||
      ext === '.md' ||
      att.mimeType === 'text/plain' ||
      att.mimeType === 'text/markdown'
    ) {
      return new TextDecoder('utf-8', { fatal: false }).decode(att.bytes).trim().slice(0, 100_000)
    }
    if (ext === '.pdf' || att.mimeType === 'application/pdf') {
      const { text } = await parsePdfBytes(att.bytes)
      return text.slice(0, 100_000)
    }
    if (ext === '.docx') {
      return parseDocxBytes(att.bytes).slice(0, 100_000)
    }
    if (ext === '.xlsx') {
      return parseXlsxBytes(att.bytes).slice(0, 100_000)
    }
    if (ext === '.pptx') {
      return parsePptxBytes(att.bytes).slice(0, 100_000)
    }
    if (ext === '.csv') {
      return parseCsvBytes(att.bytes).slice(0, 100_000)
    }
    if (ext === '.eml' || att.mimeType === 'message/rfc822') {
      return parseEmlBytes(att.bytes, att.filename).rawText.slice(0, 100_000)
    }
  } catch {
    return ''
  }
  return ''
}

function enrichTextMetadata(
  rawText: string,
  fallbackTitle: string,
  externalRef: string,
): ParsedIngestionResult {
  const kind = detectSourceKindFromText(rawText)
  const senderMatch = /^(?:from|de|expéditeur)\s*:\s*(.+)$/im.exec(rawText.slice(0, 1_500))
  const toMatch = /^(?:to|à|destinataires?)\s*:\s*(.+)$/im.exec(rawText.slice(0, 1_500))
  const dateMatch = /^(?:date)\s*:\s*(.+)$/im.exec(rawText.slice(0, 1_500))

  const sender = senderMatch?.[1]?.trim().slice(0, 200) ?? ''
  const participants = [...parseParticipants(sender), ...parseParticipants(toMatch?.[1])]

  return {
    kind,
    title: deriveTitleFromText(rawText, fallbackTitle).slice(0, 200),
    senderOrAuthor: sender,
    participants: [...new Set(participants)].slice(0, 50),
    occurredAt: dateMatch?.[1] ? parseEmailDateToIso(dateMatch[1]) : todayIsoDate(),
    rawText: rawText.slice(0, 1_000_000),
    externalRef: externalRef.slice(0, 480),
    attachments: [],
  }
}

export async function parseIngestedPayload(
  payload: ParserRequestPayload,
): Promise<ParsedIngestionResult> {
  if (payload.kind === 'parse-clipboard') {
    if (payload.imageBytes && payload.imageBytes.byteLength > 0) {
      if (payload.imageBytes.byteLength > MAX_INGESTION_BYTES) {
        throw new Error('Image trop volumineuse')
      }
      const mime = payload.imageMimeType || 'image/png'
      const ext = mime.includes('jpeg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png'
      const today = todayIsoDate()
      const filename = `capture-${today}.${ext}`
      return {
        kind: 'image',
        title: (payload.titleHint || `Capture d’écran du ${today}`).slice(0, 200),
        senderOrAuthor: '',
        participants: [],
        occurredAt: today,
        rawText: '',
        externalRef: filename,
        attachments: [
          {
            filename,
            mimeType: mime,
            bytes: payload.imageBytes,
            extractedText: '',
          },
        ],
      }
    }

    const htmlText = payload.html ? htmlToStructuredText(payload.html) : ''
    const plainText = (payload.text ?? '').replace(/\r\n?/g, '\n').trim()
    const chosen = htmlText.length > plainText.length ? htmlText : plainText
    if (!chosen) {
      throw new Error('Contenu collé vide')
    }
    return enrichTextMetadata(chosen, payload.titleHint || 'Extrait collé', '')
  }

  const { fileName, bytes } = payload
  if (bytes.byteLength === 0) throw new Error('Fichier vide')
  if (bytes.byteLength > MAX_INGESTION_BYTES) throw new Error('Fichier trop volumineux')

  const ext = extname(fileName).toLowerCase()
  const mime = inferMimeFromFilename(fileName, payload.mimeType)

  if (ext === '.msg') {
    const parsed = parseMsgBytes(bytes, fileName)
    for (const att of parsed.attachments) {
      att.extractedText = await extractAttachmentText(att, 1)
    }
    return parsed
  }

  if (ext === '.eml') {
    const parsed = parseEmlBytes(bytes, fileName)
    for (const att of parsed.attachments) {
      att.extractedText = await extractAttachmentText(att, 1)
    }
    return parsed
  }

  if (ext === '.pdf') {
    const { text } = await parsePdfBytes(bytes)
    return {
      kind: 'document',
      title: fileName.replace(/\.pdf$/i, '').slice(0, 200) || 'Document PDF',
      senderOrAuthor: '',
      participants: [],
      occurredAt: todayIsoDate(),
      rawText: text.slice(0, 1_000_000),
      externalRef: fileName.slice(0, 480),
      attachments: [
        {
          filename: fileName.slice(0, 180),
          mimeType: mime,
          bytes,
          extractedText: text.slice(0, 100_000),
        },
      ],
    }
  }

  if (ext === '.xlsx' || ext === '.csv') {
    const table = ext === '.xlsx' ? parseXlsxBytes(bytes) : parseCsvBytes(bytes)
    if (!table.trim()) throw new Error('Tableur vide')
    return {
      kind: 'document',
      title: fileName.replace(/\.(xlsx|csv)$/i, '').slice(0, 200) || 'Tableur',
      senderOrAuthor: '',
      participants: [],
      occurredAt: todayIsoDate(),
      rawText: table.slice(0, 1_000_000),
      externalRef: fileName.slice(0, 480),
      attachments: [
        {
          filename: fileName.slice(0, 180),
          mimeType: mime,
          bytes,
          extractedText: table.slice(0, 100_000),
        },
      ],
    }
  }

  if (ext === '.docx') {
    const text = parseDocxBytes(bytes)
    return {
      kind: 'document',
      title: fileName.replace(/\.docx$/i, '').slice(0, 200) || 'Document Word',
      senderOrAuthor: '',
      participants: [],
      occurredAt: todayIsoDate(),
      rawText: text.slice(0, 1_000_000),
      externalRef: fileName.slice(0, 480),
      attachments: [
        {
          filename: fileName.slice(0, 180),
          mimeType: mime,
          bytes,
          extractedText: text.slice(0, 100_000),
        },
      ],
    }
  }

  if (ext === '.pptx') {
    const text = parsePptxBytes(bytes)
    return {
      kind: 'document',
      title: fileName.replace(/\.pptx$/i, '').slice(0, 200) || 'Présentation PowerPoint',
      senderOrAuthor: '',
      participants: [],
      occurredAt: todayIsoDate(),
      rawText: text.slice(0, 1_000_000),
      externalRef: fileName.slice(0, 480),
      attachments: [
        {
          filename: fileName.slice(0, 180),
          mimeType: mime,
          bytes,
          extractedText: text.slice(0, 100_000),
        },
      ],
    }
  }

  if (IMAGE_EXTENSIONS.has(ext)) {
    return {
      kind: 'image',
      title: fileName.replace(/\.[^.]+$/, '').slice(0, 200) || 'Image importée',
      senderOrAuthor: '',
      participants: [],
      occurredAt: todayIsoDate(),
      rawText: '',
      externalRef: fileName.slice(0, 480),
      attachments: [
        {
          filename: fileName.slice(0, 180),
          mimeType: mime,
          bytes,
          extractedText: '',
        },
      ],
    }
  }

  if (ext === '.txt' || ext === '.md') {
    const text = new TextDecoder('utf-8', { fatal: false })
      .decode(bytes)
      .replace(/\r\n?/g, '\n')
      .trim()
    if (!text) throw new Error('Document texte vide')
    const base = enrichTextMetadata(text, fileName.replace(/\.[^.]+$/, ''), fileName)
    return {
      ...base,
      attachments: [
        {
          filename: fileName.slice(0, 180),
          mimeType: mime,
          bytes,
          extractedText: text.slice(0, 100_000),
        },
      ],
    }
  }

  throw new Error(`Extension non supportée : ${ext || 'inconnue'}`)
}
