/**
 * Migration v17 : contexte de travail de l'utilisateur (ADR-034). Ligne unique (`id = 1`)
 * contenant le document Markdown joint aux appels IA.
 */
export const SCHEMA_V17 = `
CREATE TABLE work_context (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  content_markdown TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
`
