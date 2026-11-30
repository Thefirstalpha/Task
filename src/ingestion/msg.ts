import MsgReader, { type FieldsData } from '@kenjiuno/msgreader'
import type { ParsedAttachment, ParsedIngestionResult } from '@shared/ingestion/model'
import { parseEmailDateToIso } from './eml'
import { deriveTitleFromText, htmlToStructuredText } from './html-sanitize'

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(copy).set(bytes)
  return copy
}

function guessMimeFromName(filename: string): string {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.pdf')) return 'application/pdf'
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  }
  if (lower.endsWith('.msg')) return 'application/vnd.ms-outlook'
  if (lower.endsWith('.eml')) return 'message/rfc822'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.md')) return 'text/markdown'
  if (lower.endsWith('.txt')) return 'text/plain'
  return 'application/octet-stream'
}

function formatSender(data: FieldsData): string {
  const name = data.senderName?.trim() ?? ''
  const smtp = data.senderSmtpAddress?.trim() || data.sentRepresentingSmtpAddress?.trim() || ''
  const rawEmail =
    smtp || (data.senderEmail && data.senderEmail.includes('@') ? data.senderEmail.trim() : '')
  if (name && rawEmail && name !== rawEmail) return `${name} <${rawEmail}>`
  return (name || rawEmail).slice(0, 200)
}

function extractHeaderValue(headers: string | undefined, headerName: string): string | undefined {
  if (!headers) return undefined
  const pattern = new RegExp(`^${headerName}\\s*:\\s*(.+)$`, 'im')
  const match = pattern.exec(headers)
  return match?.[1]?.trim()
}

/**
 * Parse un message Outlook `.msg` (format binaire CFBF) sans Outlook installé.
 */
export function parseMsgBytes(bytes: Uint8Array, fallbackName: string): ParsedIngestionResult {
  const reader = new MsgReader(toArrayBuffer(bytes))
  const data = reader.getFileData()
  if (data.error) {
    throw new Error(`Message Outlook illisible : ${data.error}`)
  }

  const sender = formatSender(data)
  const recipients = (data.recipients ?? [])
    .map((recip) => {
      const r = recip as FieldsData & { email?: string; name?: string }
      const name = r.name?.trim() ?? ''
      const email = r.email && r.email.includes('@') ? r.email.trim() : ''
      if (name && email && name !== email) return `${name} <${email}>`
      return name || email
    })
    .filter(Boolean)

  const participants = [...new Set([sender, ...recipients].filter(Boolean))].slice(0, 50)
  const dateHeader =
    extractHeaderValue(data.headers, 'Date') ?? data.clientSubmitTime ?? data.messageDeliveryTime
  const occurredAt = parseEmailDateToIso(dateHeader)
  const messageId = extractHeaderValue(data.headers, 'Message-ID') ?? ''

  const plainBody = data.body?.trim() ?? ''
  const htmlSource =
    data.bodyHtml?.trim() ??
    (data.html ? new TextDecoder('utf-8', { fatal: false }).decode(data.html) : '')
  const rawText = plainBody || (htmlSource ? htmlToStructuredText(htmlSource) : '')

  const attachments: ParsedAttachment[] = []
  for (const attMeta of data.attachments ?? []) {
    if (attMeta.innerMsgContent) continue
    try {
      const att = reader.getAttachment(attMeta)
      const filename = (att.fileName || `piece-jointe-${attachments.length + 1}`).slice(0, 180)
      attachments.push({
        filename,
        mimeType: guessMimeFromName(filename),
        bytes: att.content,
        extractedText: '',
      })
    } catch {
      // Certaines pièces jointes OLE intégrées ne fournissent pas de flux binaire direct.
    }
  }

  const title =
    data.subject?.trim() ||
    deriveTitleFromText(rawText, fallbackName.replace(/\.msg$/i, '') || 'Message Outlook')

  return {
    kind: 'email',
    title: title.slice(0, 200),
    senderOrAuthor: sender,
    participants,
    occurredAt,
    rawText,
    externalRef: messageId.slice(0, 480) || fallbackName.slice(0, 480),
    attachments,
  }
}
