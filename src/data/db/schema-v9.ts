/**
 * Migration v9 : état des rappels de tâches (anti-répétition) et libellé de consommation
 * `reminders` pour le journal IA. Le CHECK de `ai_usage.feature` ne peut pas être modifié en
 * place : la table est reconstruite et ses lignes recopiées.
 */
export const SCHEMA_V9 = `
CREATE TABLE task_reminder (
  task_id TEXT PRIMARY KEY REFERENCES task(id) ON DELETE CASCADE,
  last_notified_at TEXT NOT NULL,
  last_kind TEXT NOT NULL CHECK (last_kind IN ('deadline-soon', 'critical', 'routine')),
  last_due_key TEXT NOT NULL DEFAULT ''
) STRICT;

CREATE TABLE ai_usage_next (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL,
  feature TEXT NOT NULL CHECK (feature IN ('test', 'analysis', 'chat', 'briefing', 'docs', 'reminders')),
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
