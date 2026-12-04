/**
 * Migration v12 : fiche d'extraction structurée par source (ADR-026). Contrairement à
 * `source_analysis`, elle est conservée après validation et supprimée avec la source.
 * Les sources antérieures n'ont pas de ligne : leur fiche locale est calculée à la lecture.
 */
export const SCHEMA_V12 = `
CREATE TABLE source_extract (
  source_id TEXT PRIMARY KEY REFERENCES source_item(id) ON DELETE CASCADE,
  extract_json TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
`
