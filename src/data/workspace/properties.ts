import {
  normalizePropertyKey,
  normalizePropertyValue,
  PROPERTY_LIMITS,
  propertyValueSchema,
  type EntityProperty,
  type PropertyEntityKind,
  type PropertyKeyUsage,
  type PropertyOrigin,
  type PropertyType,
  type PropertyVisibility,
} from '@shared/properties'
import { uuidv7 } from '@shared/uuid'
import type { WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { fail, mapSqliteError, nowIso, ok } from './helpers'

interface PropertyRow {
  id: string
  entity_kind: PropertyEntityKind
  entity_id: string
  key: string
  value_type: PropertyType
  value_json: string
  visibility: PropertyVisibility
  origin: PropertyOrigin
  source_id: string | null
  created_at: string
  updated_at: string
}

const ENTITY_TABLES: Record<PropertyEntityKind, string> = {
  project: 'project',
  task: 'task',
  note: 'note',
  event: 'project_event',
  source: 'source_item',
}

function toProperty(row: PropertyRow): EntityProperty | null {
  try {
    const value = propertyValueSchema.safeParse(JSON.parse(row.value_json))
    if (!value.success) return null
    return {
      id: row.id,
      entityKind: row.entity_kind,
      entityId: row.entity_id,
      key: row.key,
      type: row.value_type,
      value: value.data,
      visibility: row.visibility,
      origin: row.origin,
      sourceId: row.source_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }
  } catch {
    return null
  }
}

export function entityExists(db: Db, kind: PropertyEntityKind, id: string): boolean {
  return db.prepare(`SELECT 1 FROM ${ENTITY_TABLES[kind]} WHERE id = ?`).get(id) !== undefined
}

/** Propriétés d'une ou plusieurs entités d'un même type, triées par clé. */
export function loadProperties(
  db: Db,
  kind: PropertyEntityKind,
  entityIds: readonly string[],
  includeHidden: boolean,
): EntityProperty[] {
  if (entityIds.length === 0) return []
  const placeholders = entityIds.map(() => '?').join(', ')
  const rows = db
    .prepare(
      `SELECT * FROM entity_property
       WHERE entity_kind = ? AND entity_id IN (${placeholders})
       ${includeHidden ? '' : "AND visibility = 'visible'"}
       ORDER BY key COLLATE NOCASE`,
    )
    .all(kind, ...entityIds) as PropertyRow[]
  return rows.map(toProperty).filter((property): property is EntityProperty => property !== null)
}

export function listEntityProperties(
  db: Db,
  { entityKind, entityIds, includeHidden }: WorkspaceInputs['entityPropertiesList'],
): WorkspaceResult<EntityProperty[]> {
  return ok(loadProperties(db, entityKind, entityIds, includeHidden ?? false))
}

export interface PropertyWrite {
  entityKind: PropertyEntityKind
  entityId: string
  key: string
  type: PropertyType
  value: unknown
  visibility: PropertyVisibility
  origin: PropertyOrigin
  sourceId: string | null
}

/**
 * Crée ou remplace la propriété `key` d'une entité. Renvoie `null` si la clé ou la valeur ne
 * correspondent pas au type, ou si l'entité a déjà le nombre maximal de propriétés.
 */
export function upsertProperty(db: Db, write: PropertyWrite, now: string): string | null {
  const key = normalizePropertyKey(write.key)
  const value = normalizePropertyValue(write.type, write.value)
  if (!key || value === null) return null
  const existing = db
    .prepare('SELECT id FROM entity_property WHERE entity_kind = ? AND entity_id = ? AND key = ?')
    .get(write.entityKind, write.entityId, key) as { id: string } | undefined
  if (existing) {
    db.prepare(
      `UPDATE entity_property SET value_type = ?, value_json = ?, visibility = ?, origin = ?,
         source_id = ?, updated_at = ? WHERE id = ?`,
    ).run(
      write.type,
      JSON.stringify(value),
      write.visibility,
      write.origin,
      write.sourceId,
      now,
      existing.id,
    )
    return existing.id
  }
  const count = db
    .prepare('SELECT count(*) AS n FROM entity_property WHERE entity_kind = ? AND entity_id = ?')
    .get(write.entityKind, write.entityId) as { n: number }
  if (count.n >= PROPERTY_LIMITS.perEntity) return null
  const id = uuidv7()
  db.prepare(
    `INSERT INTO entity_property (
      id, entity_kind, entity_id, key, value_type, value_json, visibility, origin, source_id,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    write.entityKind,
    write.entityId,
    key,
    write.type,
    JSON.stringify(value),
    write.visibility,
    write.origin,
    write.sourceId,
    now,
    now,
  )
  return id
}

export function setEntityProperty(
  db: Db,
  input: WorkspaceInputs['entityPropertySet'],
): WorkspaceResult<{ id: string }> {
  if (!entityExists(db, input.entityKind, input.entityId)) return fail('invalid-reference')
  try {
    const id = upsertProperty(
      db,
      {
        entityKind: input.entityKind,
        entityId: input.entityId,
        key: input.key,
        type: input.type,
        value: input.value,
        visibility: input.visibility ?? 'visible',
        origin: 'user',
        sourceId: null,
      },
      nowIso(),
    )
    // Valeur déjà validée par le schéma : un refus ici signifie la limite de propriétés atteinte.
    return id ? ok({ id }) : fail('generic')
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteEntityProperty(
  db: Db,
  { id }: WorkspaceInputs['entityPropertyDelete'],
): WorkspaceResult<null> {
  const info = db.prepare('DELETE FROM entity_property WHERE id = ?').run(id)
  return info.changes > 0 ? ok(null) : fail('not-found')
}

/** Clés déjà employées pour un type d'entité (suggestions de saisie), les plus utilisées d'abord. */
export function listPropertyKeys(
  db: Db,
  { entityKind }: WorkspaceInputs['entityPropertyKeys'],
): WorkspaceResult<PropertyKeyUsage[]> {
  const rows = db
    .prepare(
      `SELECT key, value_type AS type, count(*) AS count FROM entity_property
       WHERE entity_kind = ? AND visibility = 'visible'
       GROUP BY key, value_type ORDER BY count DESC, key COLLATE NOCASE LIMIT 100`,
    )
    .all(entityKind) as PropertyKeyUsage[]
  return ok(rows)
}
