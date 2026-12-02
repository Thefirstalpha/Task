import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'

const call = {
  feature: 'chat' as const,
  provider: 'anthropic' as const,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
}

describe('Consommation IA et briefings', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-usage-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  it('cumule tokens et coût estimé, et sépare les modèles sans tarif', () => {
    const record = (model: string, inputTokens: number, outputTokens: number) =>
      dispatchWorkspace(db, 'aiUsageRecord', { ...call, model, inputTokens, outputTokens })
    expect(record('claude-opus-5-5', 1_000_000, 0).ok).toBe(true)
    expect(record('claude-opus-5-5', 0, 500_000).ok).toBe(true)
    expect(record('gemini-2.5-pro', 1_000, 1_000).ok).toBe(true)

    const summary = dispatchWorkspace(db, 'aiUsageSummary', {})
    if (!summary.ok) throw new Error('aiUsageSummary failed')
    expect(summary.value.allTime.calls).toBe(3)
    expect(summary.value.allTime.inputTokens).toBe(1_001_000)
    expect(summary.value.allTime.costUsd).toBeCloseTo(4 + 10, 6)
    expect(summary.value.allTime.unpricedCalls).toBe(1)
    expect(summary.value.month.calls).toBe(3)
    expect(summary.value.monthByModel.map((row) => row.model)).toContain('gemini-2.5-pro')
    expect(summary.value.monthByFeature[0]?.feature).toBe('chat')
  })

  it('liste les briefings du plus récent au plus ancien, sans contenu', () => {
    const save = (briefingDate: string) =>
      dispatchWorkspace(db, 'briefingSave', {
        briefingDate,
        summaryMarkdown: `Briefing du ${briefingDate}`,
        highlightedTaskIds: [],
        model: 'claude-haiku-5-5',
      })
    save('2026-12-01')
    save('2026-12-03')
    save('2026-12-02')

    const list = dispatchWorkspace(db, 'briefingsList', {})
    if (!list.ok) throw new Error('briefingsList failed')
    expect(list.value.map((item) => item.briefingDate)).toEqual([
      '2026-12-03',
      '2026-12-02',
      '2026-12-01',
    ])
    expect(list.value[0]).not.toHaveProperty('summaryMarkdown')

    const archived = dispatchWorkspace(db, 'briefingGet', { date: '2026-12-01' })
    if (!archived.ok || !archived.value) throw new Error('briefingGet failed')
    expect(archived.value.summaryMarkdown).toBe('Briefing du 2026-12-01')
  })

  it('purge les entrées anciennes ou tout le journal de consommation IA', () => {
    db.prepare(
      `INSERT INTO ai_usage (
        occurred_at, feature, provider, model,
        input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd
      ) VALUES (?, 'chat', 'anthropic', 'claude-sonnet-4-5', 100, 50, 0, 0, 0.01)`,
    ).run('2020-01-01T10:00:00.000Z')

    dispatchWorkspace(db, 'aiUsageRecord', {
      feature: 'analysis',
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
      inputTokens: 200,
      outputTokens: 100,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    })

    const partial = dispatchWorkspace(db, 'aiUsagePurge', { keepMonths: 3 })
    expect(partial).toEqual({ ok: true, value: { deleted: 1 } })

    const afterPartial = dispatchWorkspace(db, 'aiUsageSummary', {})
    if (!afterPartial.ok) throw new Error('aiUsageSummary failed')
    expect(afterPartial.value.allTime.calls).toBe(1)

    const full = dispatchWorkspace(db, 'aiUsagePurge', { keepMonths: null })
    expect(full).toEqual({ ok: true, value: { deleted: 1 } })

    const afterFull = dispatchWorkspace(db, 'aiUsageSummary', {})
    if (!afterFull.ok) throw new Error('aiUsageSummary failed')
    expect(afterFull.value.allTime.calls).toBe(0)
  })
})
