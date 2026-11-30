/**
 * Migration v5 : pages de documentation structurée par projet (sommaire hiérarchique façon OneNote),
 * propositions de mise à jour IA à valider, et indexation plein texte FTS5.
 */
export const SCHEMA_V5 = `
CREATE TABLE project_doc_page (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES project_doc_page(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  body_markdown TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  ai_suggested INTEGER NOT NULL DEFAULT 0 CHECK (ai_suggested IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_project_doc_page_project
  ON project_doc_page(project_id, position ASC, created_at ASC);

CREATE TABLE project_doc_proposal (
  project_id TEXT PRIMARY KEY REFERENCES project(id) ON DELETE CASCADE,
  proposal_json TEXT NOT NULL,
  model TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE TRIGGER trg_fts_doc_ai AFTER INSERT ON project_doc_page BEGIN
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('doc', new.id, new.project_id, new.title, new.body_markdown);
END;

CREATE TRIGGER trg_fts_doc_au AFTER UPDATE ON project_doc_page BEGIN
  DELETE FROM search_index WHERE kind = 'doc' AND entity_id = old.id;
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('doc', new.id, new.project_id, new.title, new.body_markdown);
END;

CREATE TRIGGER trg_fts_doc_ad AFTER DELETE ON project_doc_page BEGIN
  DELETE FROM search_index WHERE kind = 'doc' AND entity_id = old.id;
END;
`
