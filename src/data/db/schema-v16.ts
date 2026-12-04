/**
 * Migration v16 : propriétés typées libres sur les entités (ADR-031). La référence est
 * polymorphe (`entity_kind` + `entity_id`) : des déclencheurs suppriment les propriétés d'une
 * entité supprimée, faute de clé étrangère possible.
 */
const CLEANUP = (table: string, kind: string) => `
CREATE TRIGGER trg_property_cleanup_${kind} AFTER DELETE ON ${table} BEGIN
  DELETE FROM entity_property WHERE entity_kind = '${kind}' AND entity_id = old.id;
END;`

export const SCHEMA_V16 = `
CREATE TABLE entity_property (
  id TEXT PRIMARY KEY,
  entity_kind TEXT NOT NULL CHECK (entity_kind IN ('project', 'task', 'note', 'event', 'source')),
  entity_id TEXT NOT NULL,
  key TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 80),
  value_type TEXT NOT NULL
    CHECK (value_type IN ('text', 'number', 'date', 'boolean', 'person', 'url', 'status', 'list')),
  value_json TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'visible' CHECK (visibility IN ('visible', 'hidden')),
  origin TEXT NOT NULL DEFAULT 'user' CHECK (origin IN ('user', 'ai', 'system')),
  source_id TEXT REFERENCES source_item(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (entity_kind, entity_id, key)
) STRICT;

CREATE INDEX idx_entity_property_entity ON entity_property(entity_kind, entity_id);
CREATE INDEX idx_entity_property_key ON entity_property(entity_kind, key);
${CLEANUP('project', 'project')}
${CLEANUP('task', 'task')}
${CLEANUP('note', 'note')}
${CLEANUP('project_event', 'event')}
${CLEANUP('source_item', 'source')}
`
