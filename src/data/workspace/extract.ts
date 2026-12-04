import { buildLocalExtract, sourceExtractSchema, type SourceExtract } from '@shared/ai/extract'
import type { WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { fail, mapSqliteError, nowIso, ok, parseStringArray } from './helpers'

interface SourceForExtract {
  kind: string
  sender_or_author: string
  participants_json: string
  occurred_at: string
  raw_text: string
}

function localExtractFor(db: Db, sourceId: string): SourceExtract | null {
  const source = db
    .prepare(
      `SELECT kind, sender_or_author, participants_json, occurred_at, raw_text
       FROM source_item WHERE id = ?`,
    )
    .get(sourceId) as SourceForExtract | undefined
  if (!source) return null
  const attachments = db
    .prepare(
      `SELECT filename, extracted_text AS extractedText FROM source_attachment
       WHERE source_id = ? ORDER BY created_at ASC`,
    )
    .all(sourceId) as Array<{ filename: string; extractedText: string }>
  return buildLocalExtract(
    {
      kind: source.kind,
      senderOrAuthor: source.sender_or_author,
      participants: parseStringArray(source.participants_json),
      occurredAt: source.occurred_at,
      rawText: source.raw_text,
      attachments,
    },
    nowIso(),
  )
}

/**
 * Fiche structurée d'une source. Une source importée avant la v12 (ou dont la fiche stockée est
 * illisible) reçoit sa fiche locale, calculée à la volée : la fiche existe toujours.
 */
export function getSourceExtract(
  db: Db,
  { sourceId }: WorkspaceInputs['sourceExtractGet'],
): WorkspaceResult<SourceExtract> {
  const row = db
    .prepare('SELECT extract_json FROM source_extract WHERE source_id = ?')
    .get(sourceId) as { extract_json: string } | undefined
  if (row) {
    try {
      const parsed = sourceExtractSchema.safeParse(JSON.parse(row.extract_json))
      if (parsed.success) return ok(parsed.data)
    } catch {
      // JSON illisible : on retombe sur la fiche locale.
    }
  }
  const local = localExtractFor(db, sourceId)
  return local ? ok(local) : fail('not-found')
}

export function saveSourceExtract(
  db: Db,
  { sourceId, extract }: WorkspaceInputs['sourceExtractSave'],
): WorkspaceResult<null> {
  const exists = db.prepare('SELECT 1 FROM source_item WHERE id = ?').get(sourceId)
  if (!exists) return fail('not-found')
  try {
    insertSourceExtract(db, sourceId, extract)
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

/** Écrit (ou remplace) la fiche d'une source ; à appeler dans la transaction de l'appelant si besoin. */
export function insertSourceExtract(db: Db, sourceId: string, extract: SourceExtract): void {
  const now = nowIso()
  db.prepare(
    `INSERT INTO source_extract (source_id, extract_json, model, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(source_id) DO UPDATE SET
       extract_json = excluded.extract_json,
       model = excluded.model,
       updated_at = excluded.updated_at`,
  ).run(sourceId, JSON.stringify(extract), extract.model, now, now)
}
