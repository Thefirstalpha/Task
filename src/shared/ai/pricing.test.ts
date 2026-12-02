import { describe, expect, it } from 'vitest'
import { estimateCostUsd, isPricedModel, normalizeModelId } from './pricing'

const none = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }

describe('pricing', () => {
  it('normalise préfixe de plateforme, date et casse', () => {
    expect(normalizeModelId('anthropic.claude-opus-5-5')).toBe('claude-opus-5-5')
    expect(normalizeModelId('claude-haiku-4-5@20251001')).toBe('claude-haiku-4-5')
    expect(normalizeModelId('Claude-Sonnet-5-5')).toBe('claude-sonnet-5-5')
    expect(isPricedModel('gemini-2.5-pro')).toBe(false)
  })

  it('calcule le coût entrée / sortie en dollars par million de tokens', () => {
    // Opus 5.5 : 4 $ / 20 $ par MTok
    expect(
      estimateCostUsd('claude-opus-5-5', {
        ...none,
        inputTokens: 1_000_000,
        outputTokens: 500_000,
      }),
    ).toBeCloseTo(4 + 10, 6)
  })

  it('applique lecture et écriture de cache', () => {
    // Sonnet 5.5 : entrée 2 $, lecture cache 0,10 $, écriture cache 1,25 × 2 $
    const cost = estimateCostUsd('claude-sonnet-5-5', {
      ...none,
      cacheReadTokens: 1_000_000,
      cacheWriteTokens: 1_000_000,
    })
    expect(cost).toBeCloseTo(0.1 + 2.5, 6)
  })

  it('passe au tarif « prompt long » de Haiku 5.5 au-delà de 100K tokens', () => {
    const short = estimateCostUsd('claude-haiku-5-5', { ...none, inputTokens: 100_000 })
    const long = estimateCostUsd('claude-haiku-5-5', { ...none, inputTokens: 100_001 })
    expect(short).toBeCloseTo(0.01, 6)
    expect(long).toBeCloseTo(0.0500005, 6)
  })

  it('renvoie null pour un modèle sans tarif connu', () => {
    expect(estimateCostUsd('gemini-2.5-pro', { ...none, inputTokens: 10 })).toBeNull()
  })
})
