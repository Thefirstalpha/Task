import type { AiChatPlan } from '@shared/ai/model'
import { aiImpactPlanSchema } from '@shared/ai/schemas'
import type { WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { fail, mapSqliteError, nowIso, ok, sourceExists } from './helpers'

/** Post-actions proposées pour une source, ou `null` (aucune, ou proposition illisible). */
export function getSourceImpact(
  db: Db,
  { sourceId }: WorkspaceInputs['sourceImpactGet'],
): WorkspaceResult<AiChatPlan | null> {
  const row = db
    .prepare('SELECT plan_json FROM source_impact WHERE source_id = ?')
    .get(sourceId) as { plan_json: string } | undefined
  if (!row) return ok(null)
  try {
    const parsed = aiImpactPlanSchema.safeParse(JSON.parse(row.plan_json))
    return ok(parsed.success ? parsed.data : null)
  } catch {
    return ok(null)
  }
}

export function saveSourceImpact(
  db: Db,
  { sourceId, plan }: WorkspaceInputs['sourceImpactSave'],
): WorkspaceResult<null> {
  if (!sourceExists(db, sourceId)) return fail('not-found')
  try {
    db.prepare(
      `INSERT INTO source_impact (source_id, plan_json, model, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(source_id) DO UPDATE SET
         plan_json = excluded.plan_json, model = excluded.model, created_at = excluded.created_at`,
    ).run(sourceId, JSON.stringify(plan), plan.model, nowIso())
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

export function deleteSourceImpact(
  db: Db,
  { sourceId }: WorkspaceInputs['sourceImpactDelete'],
): WorkspaceResult<null> {
  db.prepare('DELETE FROM source_impact WHERE source_id = ?').run(sourceId)
  return ok(null)
}
