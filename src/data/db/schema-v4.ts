/**
 * Migration v4 (M6) : cache du briefing quotidien IA et index plein texte SQLite FTS5
 * maintenu automatiquement par déclencheurs sur les projets, événements, notes, tâches et sources.
 */
export const SCHEMA_V4 = `
CREATE TABLE daily_briefing (
  id TEXT PRIMARY KEY,
  briefing_date TEXT NOT NULL UNIQUE CHECK (date(briefing_date) IS briefing_date),
  summary_markdown TEXT NOT NULL,
  highlighted_task_ids_json TEXT NOT NULL DEFAULT '[]',
  model TEXT NOT NULL,
  generated_at TEXT NOT NULL
) STRICT;

CREATE VIRTUAL TABLE search_index USING fts5(
  kind UNINDEXED,
  entity_id UNINDEXED,
  project_id UNINDEXED,
  title,
  body,
  tokenize = 'unicode61 remove_diacritics 2'
);

-- Peuplement initial pour les bases migrées depuis v1-v3
INSERT INTO search_index (kind, entity_id, project_id, title, body)
SELECT 'project', id, id, name, trim(code || ' ' || aliases_json || ' ' || description) FROM project;

INSERT INTO search_index (kind, entity_id, project_id, title, body)
SELECT 'event', id, project_id, title, trim(content || ' ' || actors_json) FROM project_event;

INSERT INTO search_index (kind, entity_id, project_id, title, body)
SELECT 'note', id, COALESCE(project_id, ''), title, trim(body_markdown || ' ' || participants_json) FROM note;

INSERT INTO search_index (kind, entity_id, project_id, title, body)
SELECT 'task', id, COALESCE(project_id, ''), title, trim(description || ' ' || waiting_on) FROM task;

INSERT INTO search_index (kind, entity_id, project_id, title, body)
SELECT 'source', id, '', title, trim(sender_or_author || ' ' || raw_text) FROM source_item;

-- Triggers de synchronisation FTS5
CREATE TRIGGER trg_fts_project_ai AFTER INSERT ON project BEGIN
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('project', new.id, new.id, new.name, trim(new.code || ' ' || new.aliases_json || ' ' || new.description));
END;
CREATE TRIGGER trg_fts_project_au AFTER UPDATE ON project BEGIN
  DELETE FROM search_index WHERE kind = 'project' AND entity_id = old.id;
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('project', new.id, new.id, new.name, trim(new.code || ' ' || new.aliases_json || ' ' || new.description));
END;
CREATE TRIGGER trg_fts_project_ad AFTER DELETE ON project BEGIN
  DELETE FROM search_index WHERE kind = 'project' AND entity_id = old.id;
END;

CREATE TRIGGER trg_fts_event_ai AFTER INSERT ON project_event BEGIN
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('event', new.id, new.project_id, new.title, trim(new.content || ' ' || new.actors_json));
END;
CREATE TRIGGER trg_fts_event_au AFTER UPDATE ON project_event BEGIN
  DELETE FROM search_index WHERE kind = 'event' AND entity_id = old.id;
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('event', new.id, new.project_id, new.title, trim(new.content || ' ' || new.actors_json));
END;
CREATE TRIGGER trg_fts_event_ad AFTER DELETE ON project_event BEGIN
  DELETE FROM search_index WHERE kind = 'event' AND entity_id = old.id;
END;

CREATE TRIGGER trg_fts_note_ai AFTER INSERT ON note BEGIN
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('note', new.id, COALESCE(new.project_id, ''), new.title, trim(new.body_markdown || ' ' || new.participants_json));
END;
CREATE TRIGGER trg_fts_note_au AFTER UPDATE ON note BEGIN
  DELETE FROM search_index WHERE kind = 'note' AND entity_id = old.id;
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('note', new.id, COALESCE(new.project_id, ''), new.title, trim(new.body_markdown || ' ' || new.participants_json));
END;
CREATE TRIGGER trg_fts_note_ad AFTER DELETE ON note BEGIN
  DELETE FROM search_index WHERE kind = 'note' AND entity_id = old.id;
END;

CREATE TRIGGER trg_fts_task_ai AFTER INSERT ON task BEGIN
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('task', new.id, COALESCE(new.project_id, ''), new.title, trim(new.description || ' ' || new.waiting_on));
END;
CREATE TRIGGER trg_fts_task_au AFTER UPDATE ON task BEGIN
  DELETE FROM search_index WHERE kind = 'task' AND entity_id = old.id;
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('task', new.id, COALESCE(new.project_id, ''), new.title, trim(new.description || ' ' || new.waiting_on));
END;
CREATE TRIGGER trg_fts_task_ad AFTER DELETE ON task BEGIN
  DELETE FROM search_index WHERE kind = 'task' AND entity_id = old.id;
END;

CREATE TRIGGER trg_fts_source_ai AFTER INSERT ON source_item BEGIN
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('source', new.id, '', new.title, trim(new.sender_or_author || ' ' || new.raw_text));
END;
CREATE TRIGGER trg_fts_source_au AFTER UPDATE ON source_item BEGIN
  DELETE FROM search_index WHERE kind = 'source' AND entity_id = old.id;
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  VALUES ('source', new.id, '', new.title, trim(new.sender_or_author || ' ' || new.raw_text));
END;
CREATE TRIGGER trg_fts_source_ad AFTER DELETE ON source_item BEGIN
  DELETE FROM search_index WHERE kind = 'source' AND entity_id = old.id;
END;
`
