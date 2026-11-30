/**
 * Migration v3 (M5) : proposition d'analyse IA en attente de validation humaine pour une source.
 * La proposition est locale, chiffrée avec le reste de la base et supprimée à la validation / au rejet.
 */
export const SCHEMA_V3 = `
CREATE TABLE source_analysis (
  source_id TEXT PRIMARY KEY REFERENCES source_item(id) ON DELETE CASCADE,
  proposal_json TEXT NOT NULL,
  model TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;
`
