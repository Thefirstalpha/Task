/**
 * Migration v10 : libellé de consommation `notes` (reformatage de note par l'IA). Même méthode
 * que la v9 : le CHECK de `ai_usage.feature` ne se modifie pas en place, la table est reconstruite.
 */
export const SCHEMA_V10 = `
CREATE TABLE ai_usage_next (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL,
  feature TEXT NOT NULL CHECK (feature IN ('test', 'analysis', 'chat', 'briefing', 'docs', 'reminders', 'notes')),
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL CHECK (output_tokens >= 0),
  cache_read_tokens INTEGER NOT NULL DEFAULT 0 CHECK (cache_read_tokens >= 0),
  cache_write_tokens INTEGER NOT NULL DEFAULT 0 CHECK (cache_write_tokens >= 0),
  cost_usd REAL CHECK (cost_usd IS NULL OR cost_usd >= 0)
) STRICT;

INSERT INTO ai_usage_next SELECT * FROM ai_usage;
DROP TABLE ai_usage;
ALTER TABLE ai_usage_next RENAME TO ai_usage;
CREATE INDEX idx_ai_usage_occurred ON ai_usage(occurred_at);
`
