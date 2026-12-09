export const MAX_INGESTION_BYTES = 32 * 1024 * 1024
export const MAX_PDF_PAGES = 400

export const INGESTION_EXTENSIONS = [
  '.msg',
  '.eml',
  '.pdf',
  '.docx',
  '.xlsx',
  '.pptx',
  '.csv',
  '.txt',
  '.md',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
] as const

export const SOURCE_KINDS = ['email', 'teams', 'meeting', 'document', 'image', 'clipboard'] as const
export type SourceKind = (typeof SOURCE_KINDS)[number]

export const SOURCE_STATUSES = ['pending', 'processed', 'archived'] as const
export type SourceStatus = (typeof SOURCE_STATUSES)[number]

export interface ParsedAttachment {
  filename: string
  mimeType: string
  bytes: Uint8Array
  extractedText: string
}

export interface ParsedIngestionResult {
  kind: SourceKind
  title: string
  senderOrAuthor: string
  participants: string[]
  occurredAt: string
  rawText: string
  externalRef: string
  attachments: ParsedAttachment[]
}

export type IngestionStageOutcome =
  | { ok: true; sourceId: string; duplicateOfId: string | null }
  | {
      ok: false
      reason:
        'cancelled' | 'invalid-file' | 'too-large' | 'empty' | 'parse-failed' | 'vault-unavailable'
    }
