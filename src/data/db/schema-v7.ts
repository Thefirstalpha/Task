/**
 * Migration v7 : journal local de consommation IA (tokens et coût estimé par appel).
 * Aucune donnée de contenu (prompt, réponse) n'y est stockée : seulement la fonctionnalité,
 * le fournisseur, le modèle et les compteurs de tokens renvoyés par le fournisseur.
 */
export const SCHEMA_V7 = `
CREATE TABLE ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL,
  feature TEXT NOT NULL CHECK (feature IN ('test', 'analysis', 'chat', 'briefing', 'docs')),
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL CHECK (output_tokens >= 0),
  cache_read_tokens INTEGER NOT NULL DEFAULT 0 CHECK (cache_read_tokens >= 0),
  cache_write_tokens INTEGER NOT NULL DEFAULT 0 CHECK (cache_write_tokens >= 0),
  cost_usd REAL CHECK (cost_usd IS NULL OR cost_usd >= 0)
) STRICT;

CREATE INDEX idx_ai_usage_occurred ON ai_usage(occurred_at);
`
