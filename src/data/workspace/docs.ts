import type { AiDocProposal } from '@shared/ai/model'
import { aiDocProposalSchema } from '@shared/ai/schemas'
import { uuidv7 } from '@shared/uuid'
import type { WorkspaceInput, WorkspaceOutput } from '@shared/workspace/api'
import type { ProjectDocPageSummary, WorkspaceResult } from '@shared/workspace/model'
import type { Db } from '../db/connection'
import { fail, mapSqliteError, nowIso, ok, projectExists } from './helpers'

interface DocPageRow {
  id: string
  project_id: string
  parent_id: string | null
  title: string
  body_markdown: string
  position: number
  ai_suggested: number
  created_at: string
  updated_at: string
}

function toDocPageSummary(row: DocPageRow): ProjectDocPageSummary {
  return {
    id: row.id,
    projectId: row.project_id,
    parentId: row.parent_id,
    title: row.title,
    bodyMarkdown: row.body_markdown,
    position: row.position,
    aiSuggested: row.ai_suggested === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function pageInProject(db: Db, pageId: string, projectId: string): boolean {
  const row = db
    .prepare('SELECT 1 FROM project_doc_page WHERE id = ? AND project_id = ?')
    .get(pageId, projectId)
  return row !== undefined
}

function wouldCreateCycle(db: Db, pageId: string, candidateParentId: string): boolean {
  let current: string | null = candidateParentId
  const visited = new Set<string>([pageId])
  while (current !== null) {
    if (visited.has(current)) return true
    visited.add(current)
    const row = db.prepare('SELECT parent_id FROM project_doc_page WHERE id = ?').get(current) as
      { parent_id: string | null } | undefined
    current = row?.parent_id ?? null
  }
  return false
}

export function listProjectDocs(
  db: Db,
  input: WorkspaceInput<'projectDocsList'>,
): WorkspaceResult<WorkspaceOutput<'projectDocsList'>> {
  if (!projectExists(db, input.projectId)) {
    return fail('not-found')
  }
  const rows = db
    .prepare(
      `SELECT id, project_id, parent_id, title, body_markdown, position, ai_suggested, created_at, updated_at
       FROM project_doc_page
       WHERE project_id = ?
       ORDER BY position ASC, created_at ASC`,
    )
    .all(input.projectId) as DocPageRow[]
  return ok(rows.map(toDocPageSummary))
}

export function getProjectDoc(
  db: Db,
  input: WorkspaceInput<'projectDocGet'>,
): WorkspaceResult<WorkspaceOutput<'projectDocGet'>> {
  const row = db
    .prepare(
      `SELECT id, project_id, parent_id, title, body_markdown, position, ai_suggested, created_at, updated_at
       FROM project_doc_page
       WHERE id = ?`,
    )
    .get(input.id) as DocPageRow | undefined
  return row ? ok(toDocPageSummary(row)) : fail('not-found')
}

interface DocRevisionRow {
  id: number
  page_id: string
  title: string
  body_markdown: string
  origin: 'user' | 'ai'
  recorded_at: string
}

/** Historique des versions d'une page, de la plus récente (= version actuelle) à la plus ancienne. */
export function listProjectDocRevisions(
  db: Db,
  input: WorkspaceInput<'projectDocRevisionsList'>,
): WorkspaceResult<WorkspaceOutput<'projectDocRevisionsList'>> {
  const exists = db.prepare('SELECT 1 FROM project_doc_page WHERE id = ?').get(input.pageId)
  if (!exists) return fail('not-found')
  const rows = db
    .prepare(
      `SELECT id, page_id, title, body_markdown, origin, recorded_at
       FROM project_doc_revision
       WHERE page_id = ?
       ORDER BY id DESC`,
    )
    .all(input.pageId) as DocRevisionRow[]
  return ok(
    rows.map((row) => ({
      id: row.id,
      pageId: row.page_id,
      title: row.title,
      bodyMarkdown: row.body_markdown,
      origin: row.origin,
      recordedAt: row.recorded_at,
    })),
  )
}

export function createProjectDoc(
  db: Db,
  input: WorkspaceInput<'projectDocCreate'>,
): WorkspaceResult<WorkspaceOutput<'projectDocCreate'>> {
  if (!projectExists(db, input.projectId)) {
    return fail('not-found')
  }
  const parentId = input.parentId ?? null
  if (parentId !== null && !pageInProject(db, parentId, input.projectId)) {
    return fail('invalid-reference')
  }

  const now = nowIso()
  const id = uuidv7()
  const position =
    input.position ??
    (
      db
        .prepare(
          'SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM project_doc_page WHERE project_id = ?',
        )
        .get(input.projectId) as { next_pos: number }
    ).next_pos

  try {
    db.transaction(() => {
      db.prepare(
        `INSERT INTO project_doc_page
          (id, project_id, parent_id, title, body_markdown, position, ai_suggested, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).run(
        id,
        input.projectId,
        parentId,
        input.title,
        input.bodyMarkdown ?? '',
        position,
        now,
        now,
      )
      db.prepare('UPDATE project SET updated_at = ? WHERE id = ?').run(now, input.projectId)
    })()
    return ok({ id })
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function updateProjectDoc(
  db: Db,
  input: WorkspaceInput<'projectDocUpdate'>,
): WorkspaceResult<WorkspaceOutput<'projectDocUpdate'>> {
  const existing = db
    .prepare('SELECT id, project_id FROM project_doc_page WHERE id = ?')
    .get(input.id) as { id: string; project_id: string } | undefined
  if (!existing) {
    return fail('not-found')
  }

  if (input.parentId !== undefined) {
    if (input.parentId === input.id) {
      return fail('invalid-reference')
    }
    if (input.parentId !== null) {
      if (!pageInProject(db, input.parentId, existing.project_id)) {
        return fail('invalid-reference')
      }
      if (wouldCreateCycle(db, input.id, input.parentId)) {
        return fail('invalid-reference')
      }
    }
  }

  const now = nowIso()
  const sets: string[] = ['updated_at = ?', 'ai_suggested = 0']
  const params: unknown[] = [now]

  if (input.parentId !== undefined) {
    sets.push('parent_id = ?')
    params.push(input.parentId)
  }
  if (input.title !== undefined) {
    sets.push('title = ?')
    params.push(input.title)
  }
  if (input.bodyMarkdown !== undefined) {
    sets.push('body_markdown = ?')
    params.push(input.bodyMarkdown)
  }
  if (input.position !== undefined) {
    sets.push('position = ?')
    params.push(input.position)
  }

  params.push(input.id)
  try {
    db.transaction(() => {
      db.prepare(`UPDATE project_doc_page SET ${sets.join(', ')} WHERE id = ?`).run(...params)
      db.prepare('UPDATE project SET updated_at = ? WHERE id = ?').run(now, existing.project_id)
    })()
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteProjectDoc(
  db: Db,
  input: WorkspaceInput<'projectDocDelete'>,
): WorkspaceResult<WorkspaceOutput<'projectDocDelete'>> {
  const existing = db
    .prepare('SELECT project_id FROM project_doc_page WHERE id = ?')
    .get(input.id) as { project_id: string } | undefined
  if (!existing) {
    return fail('not-found')
  }
  const now = nowIso()
  db.transaction(() => {
    db.prepare('DELETE FROM project_doc_page WHERE id = ?').run(input.id)
    db.prepare('UPDATE project SET updated_at = ? WHERE id = ?').run(now, existing.project_id)
  })()
  return ok(null)
}

export function getProjectDocProposal(
  db: Db,
  input: WorkspaceInput<'projectDocProposalGet'>,
): WorkspaceResult<AiDocProposal | null> {
  const row = db
    .prepare('SELECT proposal_json FROM project_doc_proposal WHERE project_id = ?')
    .get(input.projectId) as { proposal_json: string } | undefined
  if (!row) return ok(null)

  try {
    const parsed = aiDocProposalSchema.safeParse(JSON.parse(row.proposal_json))
    return ok(parsed.success ? parsed.data : null)
  } catch {
    return ok(null)
  }
}

export function saveProjectDocProposal(
  db: Db,
  input: WorkspaceInput<'projectDocProposalSave'>,
): WorkspaceResult<null> {
  if (!projectExists(db, input.projectId)) {
    return fail('not-found')
  }
  const now = nowIso()
  try {
    db.prepare(
      `INSERT INTO project_doc_proposal (project_id, proposal_json, model, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(project_id) DO UPDATE SET
         proposal_json = excluded.proposal_json,
         model = excluded.model,
         created_at = excluded.created_at`,
    ).run(input.projectId, JSON.stringify(input.proposal), input.proposal.model, now)
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteProjectDocProposal(
  db: Db,
  input: WorkspaceInput<'projectDocProposalDelete'>,
): WorkspaceResult<null> {
  db.prepare('DELETE FROM project_doc_proposal WHERE project_id = ?').run(input.projectId)
  return ok(null)
}

export function applyProjectDocProposal(
  db: Db,
  input: WorkspaceInput<'projectDocProposalApply'>,
): WorkspaceResult<WorkspaceOutput<'projectDocProposalApply'>> {
  if (!projectExists(db, input.projectId)) {
    return fail('not-found')
  }

  for (const op of input.operations) {
    if (op.kind === 'create_page' && op.parentId !== null) {
      if (!pageInProject(db, op.parentId, input.projectId)) {
        return fail('invalid-reference')
      }
    }
    if (op.kind === 'update_page' && !pageInProject(db, op.pageId, input.projectId)) {
      return fail('not-found')
    }
  }

  const now = nowIso()
  const createdPageIds: string[] = []
  const updatedPageIds: string[] = []

  try {
    db.transaction(() => {
      let nextPos = (
        db
          .prepare(
            'SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM project_doc_page WHERE project_id = ?',
          )
          .get(input.projectId) as { next_pos: number }
      ).next_pos

      const insertStmt = db.prepare(
        `INSERT INTO project_doc_page
          (id, project_id, parent_id, title, body_markdown, position, ai_suggested, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      const updateStmt = db.prepare(
        `UPDATE project_doc_page
         SET title = ?, body_markdown = ?, ai_suggested = 1, updated_at = ?
         WHERE id = ? AND project_id = ?`,
      )

      for (const op of input.operations) {
        if (op.kind === 'create_page') {
          const id = uuidv7()
          insertStmt.run(
            id,
            input.projectId,
            op.parentId,
            op.title,
            op.bodyMarkdown,
            nextPos,
            now,
            now,
          )
          nextPos += 1
          createdPageIds.push(id)
        } else {
          updateStmt.run(op.title, op.bodyMarkdown, now, op.pageId, input.projectId)
          updatedPageIds.push(op.pageId)
        }
      }

      db.prepare('UPDATE project SET updated_at = ? WHERE id = ?').run(now, input.projectId)
      db.prepare('DELETE FROM project_doc_proposal WHERE project_id = ?').run(input.projectId)
    })()

    return ok({ createdPageIds, updatedPageIds })
  } catch (error) {
    return mapSqliteError(error)
  }
}
