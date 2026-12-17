/**
 * Migration v18 : commentaires datés des tâches (ADR-035). Journal de suivi en texte brut,
 * supprimé avec sa tâche ; `closing` marque le motif (optionnel) saisi à la fermeture.
 */
export const SCHEMA_V18 = `
CREATE TABLE task_comment (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'closing')),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX idx_task_comment_task ON task_comment(task_id, created_at DESC);
`
