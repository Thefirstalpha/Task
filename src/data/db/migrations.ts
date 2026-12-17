import type { Db } from './connection'
import { SCHEMA_V1 } from './schema-v1'
import { SCHEMA_V2 } from './schema-v2'
import { SCHEMA_V3 } from './schema-v3'
import { SCHEMA_V4 } from './schema-v4'
import { SCHEMA_V5 } from './schema-v5'
import { SCHEMA_V6 } from './schema-v6'
import { SCHEMA_V7 } from './schema-v7'
import { SCHEMA_V8 } from './schema-v8'
import { SCHEMA_V9 } from './schema-v9'
import { SCHEMA_V10 } from './schema-v10'
import { SCHEMA_V11 } from './schema-v11'
import { SCHEMA_V12 } from './schema-v12'
import { SCHEMA_V13 } from './schema-v13'
import { SCHEMA_V14 } from './schema-v14'
import { SCHEMA_V15 } from './schema-v15'
import { SCHEMA_V16 } from './schema-v16'
import { SCHEMA_V17 } from './schema-v17'
import { SCHEMA_V18 } from './schema-v18'

export interface Migration {
  version: number
  name: string
  up: string
  rebuildForeignKeys?: boolean
}

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: 'socle projets, transverses, notes, événements et tâches', up: SCHEMA_V1 },
  {
    version: 2,
    name: 'sources ingérées, pièces jointes locales et traçabilité source des événements',
    up: SCHEMA_V2,
  },
  { version: 3, name: 'propositions d’analyse IA en attente de validation', up: SCHEMA_V3 },
  { version: 4, name: 'briefing quotidien IA et recherche plein texte FTS5', up: SCHEMA_V4 },
  {
    version: 5,
    name: 'documentation structurée par projet et propositions IA associées',
    up: SCHEMA_V5,
  },
  { version: 6, name: 'historique des versions des pages de documentation', up: SCHEMA_V6 },
  { version: 7, name: 'journal local de consommation IA (tokens, coût estimé)', up: SCHEMA_V7 },
  { version: 8, name: 'heure d’échéance optionnelle des tâches', up: SCHEMA_V8 },
  { version: 9, name: 'état des rappels de tâches et libellé de consommation IA', up: SCHEMA_V9 },
  { version: 10, name: 'libellé de consommation IA pour le reformatage de notes', up: SCHEMA_V10 },
  {
    version: 11,
    name: 'recherche plein texte étendue au texte des pièces jointes',
    up: SCHEMA_V11,
  },
  { version: 12, name: 'fiche d’extraction structurée des sources', up: SCHEMA_V12 },
  { version: 13, name: 'post-actions proposées après validation d’une source', up: SCHEMA_V13 },
  { version: 14, name: 'rappels programmés à heure précise ou répétés', up: SCHEMA_V14 },
  { version: 15, name: 'historique des conversations de la bulle IA', up: SCHEMA_V15 },
  { version: 16, name: 'propriétés typées libres sur les entités', up: SCHEMA_V16 },
  { version: 17, name: 'contexte de travail de l’utilisateur', up: SCHEMA_V17 },
  { version: 18, name: 'commentaires datés des tâches', up: SCHEMA_V18 },
]

export const LATEST_SCHEMA_VERSION = MIGRATIONS.at(-1)?.version ?? 0

export class SchemaTooNewError extends Error {
  constructor(readonly found: number) {
    super(`Version de schéma ${found} inconnue`)
    this.name = 'SchemaTooNewError'
  }
}

export function schemaVersion(db: Db): number {
  const version: unknown = db.pragma('user_version', { simple: true })
  return typeof version === 'number' ? version : 0
}

export function migrate(
  db: Db,
  migrations: readonly Migration[] = MIGRATIONS,
): { from: number; to: number } {
  migrations.forEach((migration, index) => {
    if (migration.version !== index + 1) throw new Error('Migrations non contiguës')
  })
  const latest = migrations.at(-1)?.version ?? 0
  const from = schemaVersion(db)
  if (from > latest) throw new SchemaTooNewError(from)
  const pending = migrations.filter((migration) => migration.version > from)
  if (pending.length === 0) return { from, to: from }

  for (const migration of pending) {
    db.transaction(() => {
      db.exec(migration.up)
      db.pragma(`user_version = ${migration.version}`)
    }).immediate()
  }
  return { from, to: latest }
}
