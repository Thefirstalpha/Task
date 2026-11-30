/**
 * Migration v2 (M4) : sources ingérées, pièces jointes locales et traçabilité sur les événements projet.
 */
export const SCHEMA_V2 = `
CREATE TABLE source_item (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('email', 'teams', 'meeting', 'document', 'image', 'clipboard')),
  title TEXT NOT NULL,
  sender_or_author TEXT NOT NULL DEFAULT '',
  participants_json TEXT NOT NULL DEFAULT '[]',
  occurred_at TEXT NOT NULL CHECK (date(occurred_at) IS occurred_at),
  raw_text TEXT NOT NULL DEFAULT '',
  content_hash TEXT NOT NULL,
  external_ref TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_source_status_date ON source_item(status, occurred_at DESC, created_at DESC);
CREATE INDEX idx_source_hash ON source_item(content_hash);

CREATE TABLE source_attachment (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES source_item(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT '',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT NOT NULL,
  extracted_text TEXT NOT NULL DEFAULT '',
  storage_ref TEXT NOT NULL,
  is_image INTEGER NOT NULL DEFAULT 0 CHECK (is_image IN (0, 1)),
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_attachment_source ON source_attachment(source_id, created_at ASC);

ALTER TABLE project_event ADD COLUMN source_id TEXT REFERENCES source_item(id) ON DELETE SET NULL;
CREATE INDEX idx_project_event_source ON project_event(source_id);
`
