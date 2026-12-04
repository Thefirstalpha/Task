/**
 * Migration v13 : post-actions proposées après la validation d'une source (ADR-028). Une
 * proposition par source, conservée jusqu'à son application ou son rejet, supprimée avec la source.
 */
export const SCHEMA_V13 = `
CREATE TABLE source_impact (
  source_id TEXT PRIMARY KEY REFERENCES source_item(id) ON DELETE CASCADE,
  plan_json TEXT NOT NULL,
  model TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;
`
