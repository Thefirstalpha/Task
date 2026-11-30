/**
 * Schéma initial (M1 + M2) : projets, axes transverses, événements datés, notes et tâches.
 */
export const SCHEMA_V1 = `
CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;

CREATE TABLE project (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  code TEXT NOT NULL DEFAULT '',
  aliases_json TEXT NOT NULL DEFAULT '[]',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'done', 'archived')),
  color TEXT NOT NULL CHECK (color GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]'),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE transverse_topic (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL CHECK (color GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]'),
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE project_transverse (
  project_id TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES transverse_topic(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, topic_id)
) STRICT;

CREATE TABLE project_event (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('email', 'teams', 'meeting', 'decision', 'milestone', 'update')),
  occurred_at TEXT NOT NULL CHECK (date(occurred_at) IS occurred_at),
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  actors_json TEXT NOT NULL DEFAULT '[]',
  source_ref TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_project_event_project_date ON project_event(project_id, occurred_at DESC, id DESC);

CREATE TABLE project_event_transverse (
  event_id TEXT NOT NULL REFERENCES project_event(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES transverse_topic(id) ON DELETE CASCADE,
  PRIMARY KEY (event_id, topic_id)
) STRICT;

CREATE TABLE note (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES project(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  body_markdown TEXT NOT NULL DEFAULT '',
  meeting_date TEXT CHECK (meeting_date IS NULL OR date(meeting_date) IS meeting_date),
  participants_json TEXT NOT NULL DEFAULT '[]',
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_note_project_updated ON note(project_id, pinned DESC, updated_at DESC);

CREATE TABLE note_transverse (
  note_id TEXT NOT NULL REFERENCES note(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES transverse_topic(id) ON DELETE CASCADE,
  PRIMARY KEY (note_id, topic_id)
) STRICT;

CREATE TABLE task (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES project(id) ON DELETE SET NULL,
  source_note_id TEXT REFERENCES note(id) ON DELETE SET NULL,
  source_event_id TEXT REFERENCES project_event(id) ON DELETE SET NULL,
  closed_by_event_id TEXT REFERENCES project_event(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  column_status TEXT NOT NULL DEFAULT 'todo' CHECK (column_status IN ('todo', 'in_progress', 'waiting', 'done')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  importance INTEGER NOT NULL DEFAULT 2 CHECK (importance BETWEEN 1 AND 3),
  due_date TEXT CHECK (due_date IS NULL OR date(due_date) IS due_date),
  waiting_on TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_task_project_status ON task(project_id, column_status, position);
CREATE INDEX idx_task_completed ON task(project_id, completed_at DESC);

CREATE TABLE task_transverse (
  task_id TEXT NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES transverse_topic(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, topic_id)
) STRICT;

CREATE TABLE task_checklist_item (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  position INTEGER NOT NULL DEFAULT 0
) STRICT;
`
