import { isValidIsoDate, todayIsoDate } from '@shared/dates'
import type { ParsedAttachment, ParsedIngestionResult } from '@shared/ingestion/model'
import { deriveTitleFromText, htmlToStructuredText } from './html-sanitize'

const MAX_MIME_DEPTH = 8

function decodeWithCharset(bytes: Uint8Array, charset: string): string {
  const normalized = charset
    .trim()
    .toLowerCase()
    .replace(/^["']|["']$/g, '')
  const candidate =
    normalized === 'latin1' || normalized === 'iso8859-1' ? 'iso-8859-1' : normalized || 'utf-8'
  try {
    return new TextDecoder(candidate, { fatal: false }).decode(bytes)
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  }
}

function decodeQuotedPrintableBytes(raw: string): Uint8Array {
  const cleaned = raw.replace(/=\r?\n/g, '')
  const out: number[] = []
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i]
    if (ch === '=' && i + 2 < cleaned.length) {
      const hex = cleaned.slice(i + 1, i + 3)
      if (/^[0-9a-fA-F]{2}$/.test(hex)) {
        out.push(Number.parseInt(hex, 16))
        i += 2
        continue
      }
    }
    out.push(cleaned.charCodeAt(i) & 0xff)
  }
  return Uint8Array.from(out)
}

/** Décode les mots encodés RFC 2047 (`=?utf-8?B?...?=` / `=?iso-8859-1?Q?...?=`). */
export function decodeRfc2047(raw: string): string {
  const collapsed = raw.replace(/\?=\s+=\?/g, '?==?')
  return collapsed.replace(
    /=\?([^?]+)\?([BQbq])\?([^?]*)\?=/g,
    (_full, charset: string, encoding: string, payload: string) => {
      if (encoding.toUpperCase() === 'B') {
        const bytes = Buffer.from(payload, 'base64')
        return decodeWithCharset(bytes, charset)
      }
      const qpPayload = payload.replace(/_/g, ' ')
      return decodeWithCharset(decodeQuotedPrintableBytes(qpPayload), charset)
    },
  )
}

function parseHeaders(headerBlock: string): Map<string, string> {
  const unfolded = headerBlock.replace(/\r?\n([ \t]+)/g, ' ')
  const map = new Map<string, string>()
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.indexOf(':')
    if (colon <= 0) continue
    const key = line.slice(0, colon).trim().toLowerCase()
    const val = line.slice(colon + 1).trim()
    if (!map.has(key)) map.set(key, val)
  }
  return map
}

function splitHeaderAndBody(raw: string): { headerBlock: string; body: string } {
  const crlf = raw.indexOf('\r\n\r\n')
  const lf = raw.indexOf('\n\n')
  if (crlf >= 0 && (lf < 0 || crlf < lf)) {
    return { headerBlock: raw.slice(0, crlf), body: raw.slice(crlf + 4) }
  }
  if (lf >= 0) {
    return { headerBlock: raw.slice(0, lf), body: raw.slice(lf + 2) }
  }
  return { headerBlock: '', body: raw }
}

function parseParam(headerVal: string, paramName: string): string {
  const pattern = new RegExp(`(?:^|;)\\s*${paramName}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i')
  const match = pattern.exec(headerVal)
  return (match?.[1] ?? match?.[2] ?? '').trim()
}

function parseContentType(headerVal: string): {
  mimeType: string
  charset: string
  boundary: string
  name: string
} {
  const mimeType = (headerVal.split(';')[0] ?? 'text/plain').trim().toLowerCase() || 'text/plain'
  return {
    mimeType,
    charset: parseParam(headerVal, 'charset') || 'utf-8',
    boundary: parseParam(headerVal, 'boundary'),
    name: decodeRfc2047(parseParam(headerVal, 'name')),
  }
}

export function parseEmailDateToIso(raw: string | undefined): string {
  if (raw) {
    const trimmed = raw.trim()
    if (isValidIsoDate(trimmed)) return trimmed
    const parsed = Date.parse(trimmed)
    if (Number.isFinite(parsed)) {
      // Date calendaire de l'utilisateur (fuseau local), pas celle d'UTC : un e-mail reçu
      // à 00 h 30 heure de Paris ne doit pas être daté de la veille.
      const iso = todayIsoDate(new Date(parsed))
      if (isValidIsoDate(iso)) return iso
    }
  }
  return todayIsoDate()
}

export function parseParticipants(rawHeader: string | undefined): string[] {
  if (!rawHeader) return []
  const decoded = decodeRfc2047(rawHeader)
  const out: string[] = []
  let current = ''
  let inQuotes = false
  for (const ch of decoded) {
    if (ch === '"') inQuotes = !inQuotes
    if (ch === ',' && !inQuotes) {
      const cleaned = current.trim().replace(/\s+/g, ' ')
      if (cleaned) out.push(cleaned)
      current = ''
    } else {
      current += ch
    }
  }
  const tail = current.trim().replace(/\s+/g, ' ')
  if (tail) out.push(tail)
  return [...new Set(out)]
}

function decodePartBytes(body: string, transferEncoding: string): Uint8Array {
  const enc = transferEncoding.trim().toLowerCase()
  if (enc === 'base64') {
    return Buffer.from(body.replace(/\s+/g, ''), 'base64')
  }
  if (enc === 'quoted-printable') {
    return decodeQuotedPrintableBytes(body)
  }
  return Buffer.from(body, 'latin1')
}

function sanitizeAttachmentName(name: string, mimeType: string, index: number): string {
  const base = name.replace(/[/\\:*?"<>|\0]/g, '_').trim()
  if (base) return base.slice(0, 180)
  const ext = mimeType.includes('/') ? mimeType.split('/')[1]?.split('+')[0] : 'bin'
  return `piece-jointe-${index + 1}.${ext || 'bin'}`
}

interface MimeCollector {
  textParts: string[]
  htmlParts: string[]
  attachments: ParsedAttachment[]
}

function walkMimeEntity(rawEntity: string, collector: MimeCollector, depth: number): void {
  if (depth > MAX_MIME_DEPTH) return
  const { headerBlock, body } = splitHeaderAndBody(rawEntity)
  const headers = parseHeaders(headerBlock)
  const ct = parseContentType(headers.get('content-type') ?? 'text/plain; charset=utf-8')
  const transferEncoding = headers.get('content-transfer-encoding') ?? '7bit'
  const disposition = headers.get('content-disposition') ?? ''
  const dispType = (disposition.split(';')[0] ?? '').trim().toLowerCase()
  const filename = decodeRfc2047(parseParam(disposition, 'filename')) || ct.name

  if (ct.mimeType.startsWith('multipart/') && ct.boundary) {
    const marker = `--${ct.boundary}`
    const sections = body.split(marker)
    for (let i = 1; i < sections.length; i++) {
      const part = sections[i] ?? ''
      if (part.startsWith('--')) break
      const trimmed = part.replace(/^\r?\n/, '').replace(/\r?\n$/, '')
      if (trimmed) walkMimeEntity(trimmed, collector, depth + 1)
    }
    return
  }

  const bytes = decodePartBytes(body, transferEncoding)
  const isAttachment =
    dispType === 'attachment' ||
    Boolean(filename) ||
    ct.mimeType.startsWith('image/') ||
    (ct.mimeType !== 'text/plain' && ct.mimeType !== 'text/html')

  if (isAttachment) {
    collector.attachments.push({
      filename: sanitizeAttachmentName(filename, ct.mimeType, collector.attachments.length),
      mimeType: ct.mimeType,
      bytes,
      extractedText: '',
    })
    return
  }

  const decodedText = decodeWithCharset(bytes, ct.charset)
  if (ct.mimeType === 'text/plain') {
    if (decodedText.trim()) collector.textParts.push(decodedText.trim())
  } else if (ct.mimeType === 'text/html') {
    if (decodedText.trim()) collector.htmlParts.push(decodedText.trim())
  }
}

/**
 * Parse un fichier `.eml` (RFC 5322 / MIME) sans réseau ni exécution HTML.
 */
export function parseEmlBytes(bytes: Uint8Array, fallbackName: string): ParsedIngestionResult {
  const rawString = Buffer.from(bytes).toString('latin1')
  const { headerBlock } = splitHeaderAndBody(rawString)
  const headers = parseHeaders(headerBlock)

  const subject = decodeRfc2047(headers.get('subject') ?? '').trim()
  const sender = decodeRfc2047(headers.get('from') ?? '').trim()
  const participants = [
    ...parseParticipants(headers.get('from')),
    ...parseParticipants(headers.get('to')),
    ...parseParticipants(headers.get('cc')),
  ]
  const occurredAt = parseEmailDateToIso(headers.get('date'))
  const messageId = (headers.get('message-id') ?? '').trim()

  const collector: MimeCollector = { textParts: [], htmlParts: [], attachments: [] }
  walkMimeEntity(rawString, collector, 0)

  const plainBody = collector.textParts.join('\n\n').trim()
  const htmlBody =
    collector.htmlParts.length > 0 ? htmlToStructuredText(collector.htmlParts.join('\n\n')) : ''
  const rawText = plainBody || htmlBody

  const title =
    subject || deriveTitleFromText(rawText, fallbackName.replace(/\.eml$/i, '') || 'E-mail importé')

  return {
    kind: 'email',
    title: title.slice(0, 200),
    senderOrAuthor: sender.slice(0, 200),
    participants: [...new Set(participants)].slice(0, 50),
    occurredAt,
    rawText,
    externalRef: messageId.slice(0, 480) || fallbackName.slice(0, 480),
    attachments: collector.attachments,
  }
}
