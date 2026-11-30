import type { AiProposal } from '@shared/ai/model'
import { aiProposalSchema } from '@shared/ai/schemas'
import type { WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { fail, nowIso, ok, sourceExists } from './helpers'

/** Lit la proposition IA en attente de validation (null si absente ou illisible). */
export function getSourceAnalysis(
  db: Db,
  { sourceId }: WorkspaceInputs['sourceAnalysisGet'],
): WorkspaceResult<AiProposal | null> {
  const row = db
    .prepare('SELECT proposal_json, model, created_at FROM source_analysis WHERE source_id = ?')
    .get(sourceId) as { proposal_json: string; model: string; created_at: string } | undefined
  if (!row) return ok(null)
  try {
    const parsed = aiProposalSchema.safeParse(JSON.parse(row.proposal_json))
    return ok(parsed.success ? parsed.data : null)
  } catch {
    return ok(null)
  }
}

export function saveSourceAnalysis(
  db: Db,
  { sourceId, proposal }: WorkspaceInputs['sourceAnalysisSave'],
): WorkspaceResult<null> {
  if (!sourceExists(db, sourceId)) return fail('not-found')
  db.prepare(
    `INSERT INTO source_analysis (source_id, proposal_json, model, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(source_id) DO UPDATE SET
       proposal_json = excluded.proposal_json,
       model = excluded.model,
       created_at = excluded.created_at`,
  ).run(sourceId, JSON.stringify(proposal), proposal.model, nowIso())
  return ok(null)
}

export function deleteSourceAnalysis(
  db: Db,
  { sourceId }: WorkspaceInputs['sourceAnalysisDelete'],
): WorkspaceResult<null> {
  db.prepare('DELETE FROM source_analysis WHERE source_id = ?').run(sourceId)
  return ok(null)
}
