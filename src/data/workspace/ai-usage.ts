import type { AiUsageFeature, AiUsageSummary, AiUsageTotals } from '@shared/ai/model'
import { estimateCostUsd } from '@shared/ai/pricing'
import type { WorkspaceResult } from '@shared/workspace/model'
import type { WorkspaceInputs } from '@shared/workspace/schemas'
import type { Db } from '../db/connection'
import { mapSqliteError, nowIso, ok } from './helpers'

/** Enregistre la consommation d'un appel ; le coût est figé au tarif connu au moment de l'appel. */
export function recordAiUsage(
  db: Db,
  input: WorkspaceInputs['aiUsageRecord'],
): WorkspaceResult<null> {
  const cost = estimateCostUsd(input.model, input)
  try {
    db.prepare(
      `INSERT INTO ai_usage (
        occurred_at, feature, provider, model,
        input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      nowIso(),
      input.feature,
      input.provider,
      input.model,
      input.inputTokens,
      input.outputTokens,
      input.cacheReadTokens,
      input.cacheWriteTokens,
      cost,
    )
    return ok(null)
  } catch (error) {
    return mapSqliteError(error)
  }
}

interface TotalsRow {
  calls: number
  input_tokens: number | null
  output_tokens: number | null
  cache_read_tokens: number | null
  cache_write_tokens: number | null
  cost_usd: number | null
  unpriced_calls: number | null
}

const TOTALS_COLUMNS = `
  COUNT(*) AS calls,
  SUM(input_tokens) AS input_tokens,
  SUM(output_tokens) AS output_tokens,
  SUM(cache_read_tokens) AS cache_read_tokens,
  SUM(cache_write_tokens) AS cache_write_tokens,
  SUM(cost_usd) AS cost_usd,
  SUM(cost_usd IS NULL) AS unpriced_calls`

function toTotals(row: TotalsRow | undefined): AiUsageTotals {
  return {
    calls: row?.calls ?? 0,
    inputTokens: row?.input_tokens ?? 0,
    outputTokens: row?.output_tokens ?? 0,
    cacheReadTokens: row?.cache_read_tokens ?? 0,
    cacheWriteTokens: row?.cache_write_tokens ?? 0,
    costUsd: row?.cost_usd ?? 0,
    unpricedCalls: row?.unpriced_calls ?? 0,
  }
}

/** Synthèse : aujourd'hui, mois civil en cours (heure locale) et depuis le début. */
export function summarizeAiUsage(db: Db, now: Date = new Date()): WorkspaceResult<AiUsageSummary> {
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
  const totalsSince = (since: string) =>
    toTotals(
      db
        .prepare(`SELECT ${TOTALS_COLUMNS} FROM ai_usage WHERE occurred_at >= ?`)
        .get(since) as TotalsRow,
    )

  const byFeature = db
    .prepare(
      `SELECT feature, ${TOTALS_COLUMNS} FROM ai_usage WHERE occurred_at >= ?
       GROUP BY feature ORDER BY SUM(input_tokens + output_tokens) DESC`,
    )
    .all(startOfMonth) as (TotalsRow & { feature: AiUsageFeature })[]
  const byModel = db
    .prepare(
      `SELECT model, ${TOTALS_COLUMNS} FROM ai_usage WHERE occurred_at >= ?
       GROUP BY model ORDER BY SUM(input_tokens + output_tokens) DESC`,
    )
    .all(startOfMonth) as (TotalsRow & { model: string })[]
  const first = db.prepare('SELECT MIN(occurred_at) AS first FROM ai_usage').get() as {
    first: string | null
  }

  return ok({
    today: totalsSince(startOfDay),
    month: totalsSince(startOfMonth),
    allTime: totalsSince(''),
    firstRecordedAt: first.first,
    monthByFeature: byFeature.map((row) => ({ feature: row.feature, ...toTotals(row) })),
    monthByModel: byModel.map((row) => ({ model: row.model, ...toTotals(row) })),
  })
}

/**
 * Purge le journal de consommation IA : supprime tout si `keepMonths` est `null`, ou conserve
 * uniquement les N derniers mois.
 */
export function purgeAiUsage(
  db: Db,
  input: WorkspaceInputs['aiUsagePurge'],
  now: Date = new Date(),
): WorkspaceResult<{ deleted: number }> {
  try {
    if (input.keepMonths === null) {
      const info = db.prepare('DELETE FROM ai_usage').run()
      return ok({ deleted: info.changes })
    }
    const cutoff = new Date(
      now.getFullYear(),
      now.getMonth() - input.keepMonths,
      now.getDate(),
    ).toISOString()
    const info = db.prepare('DELETE FROM ai_usage WHERE occurred_at < ?').run(cutoff)
    return ok({ deleted: info.changes })
  } catch (error) {
    return mapSqliteError(error)
  }
}
