/**
 * Migration v15 : historique des conversations de la bulle IA (ADR-030). Une ligne par
 * discussion, messages en JSON (validés à l'écriture), lien facultatif vers le projet actif.
 */
export const SCHEMA_V15 = `
CREATE TABLE ai_conversation (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  project_id TEXT REFERENCES project(id) ON DELETE SET NULL,
  messages_json TEXT NOT NULL,
  message_count INTEGER NOT NULL CHECK (message_count >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_ai_conversation_updated ON ai_conversation(updated_at DESC);
`
