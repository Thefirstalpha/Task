/**
 * Migration v6 : historique des versions des pages de documentation.
 *
 * Chaque état successif (titre + corps) d'une page est figé dans `project_doc_revision` par des
 * triggers SQL, quel que soit l'écrivain (éditeur, proposition IA de la vue doc, assistant
 * conversationnel). La dernière révision correspond donc toujours à la version actuelle.
 * Les simples déplacements (parent, position) ne créent pas de version.
 */
export const SCHEMA_V6 = `
CREATE TABLE project_doc_revision (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  page_id TEXT NOT NULL REFERENCES project_doc_page(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body_markdown TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('user', 'ai')),
  recorded_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_project_doc_revision_page ON project_doc_revision(page_id, id DESC);

INSERT INTO project_doc_revision (page_id, title, body_markdown, origin, recorded_at)
SELECT id, title, body_markdown, CASE ai_suggested WHEN 1 THEN 'ai' ELSE 'user' END, updated_at
FROM project_doc_page
ORDER BY updated_at ASC, id ASC;

CREATE TRIGGER trg_doc_revision_ai AFTER INSERT ON project_doc_page BEGIN
  INSERT INTO project_doc_revision (page_id, title, body_markdown, origin, recorded_at)
  VALUES (new.id, new.title, new.body_markdown,
          CASE new.ai_suggested WHEN 1 THEN 'ai' ELSE 'user' END, new.updated_at);
END;

CREATE TRIGGER trg_doc_revision_au AFTER UPDATE OF title, body_markdown ON project_doc_page
WHEN old.title IS NOT new.title OR old.body_markdown IS NOT new.body_markdown
BEGIN
  INSERT INTO project_doc_revision (page_id, title, body_markdown, origin, recorded_at)
  VALUES (new.id, new.title, new.body_markdown,
          CASE new.ai_suggested WHEN 1 THEN 'ai' ELSE 'user' END, new.updated_at);
END;
`
