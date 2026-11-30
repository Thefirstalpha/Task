import type { SearchResultItem, SearchResultKind, WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { ok } from './helpers'

interface SearchRow {
  kind: SearchResultKind
  entity_id: string
  project_id: string
  title: string
  snippet: string
}

/**
 * Transforme une saisie libre en requête FTS5 sûre (`"terme1"* AND "terme2"*`),
 * en neutralisant guillemets et opérateurs spéciaux.
 */
export function toFtsMatchQuery(raw: string): string {
  const cleaned = raw
    .replace(/["'()*:{}\-^]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0)
    .slice(0, 12)
  if (cleaned.length === 0) return ''
  return cleaned.map((token) => `"${token}"*`).join(' AND ')
}

/**
 * Recherche plein texte SQLite FTS5 sur les projets, événements, notes, tâches et sources.
 */
export function searchWorkspace(
  db: Db,
  { query, limit = 20 }: WorkspaceInputs['workspaceSearch'],
): WorkspaceResult<SearchResultItem[]> {
  const match = toFtsMatchQuery(query)
  if (!match) return ok([])

  const rows = db
    .prepare(
      `SELECT kind, entity_id, project_id, title,
              snippet(search_index, 4, '', '', '…', 18) AS snippet
       FROM search_index
       WHERE search_index MATCH ?
       ORDER BY bm25(search_index, 2.0, 1.0)
       LIMIT ?`,
    )
    .all(match, limit) as SearchRow[]

  return ok(
    rows.map((row) => ({
      kind: row.kind,
      id: row.entity_id,
      projectId: row.project_id ? row.project_id : null,
      title: row.title,
      snippet: row.snippet.replace(/\s+/g, ' ').trim(),
    })),
  )
}
