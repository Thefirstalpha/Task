/**
 * Migration v14 : rappels programmés à une date-heure locale précise, éventuellement répétés
 * (ADR-029). Supprimés avec leur tâche ; le lien projet est simplement retiré.
 */
export const SCHEMA_V14 = `
CREATE TABLE scheduled_reminder (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  message TEXT NOT NULL DEFAULT '',
  task_id TEXT REFERENCES task(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES project(id) ON DELETE SET NULL,
  next_at TEXT NOT NULL CHECK (next_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]'),
  repeat_kind TEXT NOT NULL DEFAULT 'none'
    CHECK (repeat_kind IN ('none', 'interval', 'daily', 'weekdays', 'weekly')),
  interval_minutes INTEGER CHECK (interval_minutes IS NULL OR interval_minutes BETWEEN 5 AND 10080),
  until_at TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  last_fired_at TEXT,
  origin TEXT NOT NULL DEFAULT 'user' CHECK (origin IN ('user', 'ai')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (repeat_kind != 'interval' OR interval_minutes IS NOT NULL)
) STRICT;

CREATE INDEX idx_scheduled_reminder_due ON scheduled_reminder(active, next_at);
`
