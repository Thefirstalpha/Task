import type { WorkspaceError, WorkspaceResult } from '@shared/workspace/model'
import type { Db } from '../db/connection'

export function ok<T>(value: T): WorkspaceResult<T> {
  return { ok: true, value }
}

export function fail<T>(error: WorkspaceError): WorkspaceResult<T> {
  return { ok: false, error }
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function parseStringArray(json: string): string[] {
  try {
    const parsed: unknown = JSON.parse(json)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

export function uniqueIds(ids: readonly string[] | undefined): string[] {
  return ids ? [...new Set(ids)] : []
}

export function mapSqliteError<T>(error: unknown): WorkspaceResult<T> {
  if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return fail('duplicate-name')
    if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') return fail('invalid-reference')
  }
  throw error
}

export type LinkTable =
  'project_transverse' | 'project_event_transverse' | 'note_transverse' | 'task_transverse'

const LINK_COLUMN: Record<LinkTable, string> = {
  project_transverse: 'project_id',
  project_event_transverse: 'event_id',
  note_transverse: 'note_id',
  task_transverse: 'task_id',
}

/** Charge en une requête les topic_id groupés par entité mère. */
export function loadTopicMap(db: Db, table: LinkTable): Map<string, string[]> {
  const column = LINK_COLUMN[table]
  const rows = db.prepare(`SELECT ${column} AS owner_id, topic_id FROM ${table}`).all() as {
    owner_id: string
    topic_id: string
  }[]
  const map = new Map<string, string[]>()
  for (const row of rows) {
    const list = map.get(row.owner_id)
    if (list) list.push(row.topic_id)
    else map.set(row.owner_id, [row.topic_id])
  }
  return map
}

export function loadTopicsFor(db: Db, table: LinkTable, ownerId: string): string[] {
  const column = LINK_COLUMN[table]
  const rows = db.prepare(`SELECT topic_id FROM ${table} WHERE ${column} = ?`).all(ownerId) as {
    topic_id: string
  }[]
  return rows.map((row) => row.topic_id)
}

/** Remplace les liaisons vers `transverse_topic` pour une entité (appelé en transaction). */
export function replaceTopicLinks(
  db: Db,
  table: LinkTable,
  ownerId: string,
  topicIds: readonly string[],
): void {
  const column = LINK_COLUMN[table]
  db.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).run(ownerId)
  const insert = db.prepare(`INSERT INTO ${table} (${column}, topic_id) VALUES (?, ?)`)
  for (const topicId of uniqueIds(topicIds)) {
    insert.run(ownerId, topicId)
  }
}

export function projectExists(db: Db, projectId: string): boolean {
  const row = db.prepare('SELECT 1 FROM project WHERE id = ?').get(projectId)
  return row !== undefined
}

export function topicsExist(db: Db, topicIds: readonly string[]): boolean {
  const unique = uniqueIds(topicIds)
  if (unique.length === 0) return true
  const placeholders = unique.map(() => '?').join(', ')
  const row = db
    .prepare(`SELECT count(*) AS total FROM transverse_topic WHERE id IN (${placeholders})`)
    .get(...unique) as { total: number }
  return row.total === unique.length
}

export function sourceExists(db: Db, sourceId: string): boolean {
  const row = db.prepare('SELECT 1 FROM source_item WHERE id = ?').get(sourceId)
  return row !== undefined
}
