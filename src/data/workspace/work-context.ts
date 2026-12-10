import type { WorkContext } from '@shared/work-context'
import type { WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { nowIso, ok } from './helpers'

interface WorkContextRow {
  content_markdown: string
  updated_at: string
}

/** Contexte de travail de l'utilisateur (ADR-034) ; vide tant qu'il n'a jamais été enregistré. */
export function getWorkContext(db: Db): WorkspaceResult<WorkContext> {
  const row = db
    .prepare('SELECT content_markdown, updated_at FROM work_context WHERE id = 1')
    .get() as WorkContextRow | undefined
  return ok(
    row
      ? { contentMarkdown: row.content_markdown, updatedAt: row.updated_at }
      : { contentMarkdown: '', updatedAt: null },
  )
}

export function saveWorkContext(
  db: Db,
  { contentMarkdown }: WorkspaceInputs['workContextSave'],
): WorkspaceResult<WorkContext> {
  const updatedAt = nowIso()
  db.prepare(
    `INSERT INTO work_context (id, content_markdown, updated_at) VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       content_markdown = excluded.content_markdown,
       updated_at = excluded.updated_at`,
  ).run(contentMarkdown, updatedAt)
  return ok({ contentMarkdown, updatedAt })
}
