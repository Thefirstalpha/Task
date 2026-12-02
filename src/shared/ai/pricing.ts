/**
 * Estimation locale du coût des appels IA à partir des tokens consommés.
 *
 * Tarifs publics de l'API Anthropic en dollars US par million de tokens (relevé du 2026-11-03).
 * Une passerelle d'entreprise ou un autre fournisseur peut appliquer d'autres tarifs : le
 * montant affiché reste une estimation. Modèle inconnu → coût `null` (tokens seuls).
 */

export interface AiUsageTokens {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
}

interface ModelPrice {
  input: number
  output: number
  /** Lecture de cache ; par défaut 0,1 × entrée. */
  cacheRead?: number
  /** Tarif appliqué au-delà de `aboveInputTokens` tokens d'entrée (prompt long). */
  longContext?: { aboveInputTokens: number; input: number; output: number }
}

/** Écriture de cache (TTL 5 min) : 1,25 × le tarif d'entrée. */
const CACHE_WRITE_MULTIPLIER = 1.25
const CACHE_READ_MULTIPLIER = 0.1

export const AI_PRICING_SOURCE = 'tarifs publics de l’API Anthropic (relevé du 3 novembre 2026)'

const PRICES: Readonly<Record<string, ModelPrice>> = {
  'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
  'claude-mythos-5-2': { input: 8, output: 40, cacheRead: 0.2 },
  'claude-fable-5-1': { input: 10, output: 50, cacheRead: 0.25 },
  'claude-mythos-5-1': { input: 10, output: 50, cacheRead: 0.25 },
  'claude-fable-5': { input: 10, output: 50, cacheRead: 1 },
  'claude-mythos-5': { input: 10, output: 50, cacheRead: 1 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-opus-5': { input: 5, output: 25 },
  'claude-opus-4-8': { input: 5, output: 25 },
  'claude-opus-4-7': { input: 5, output: 25 },
  'claude-opus-4-6': { input: 5, output: 25 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-sonnet-5': { input: 2, output: 10 },
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-haiku-5-5': {
    input: 0.1,
    output: 0.5,
    longContext: { aboveInputTokens: 100_000, input: 0.5, output: 2.5 },
  },
  'claude-haiku-4-5': { input: 1, output: 5 },
}

/**
 * Ramène un identifiant de modèle à sa forme canonique : préfixe de plateforme (`anthropic.`),
 * suffixe de version datée (`-20251001`, `@20251001`) et casse ignorés.
 */
export function normalizeModelId(model: string): string {
  return model
    .trim()
    .toLowerCase()
    .replace(/^(?:[a-z0-9-]+\.)*(?=claude-)/, '')
    .replace(/(?:@|-)\d{8}$/, '')
}

export function isPricedModel(model: string): boolean {
  return normalizeModelId(model) in PRICES
}

/** Coût estimé en dollars US d'un appel, ou `null` si le modèle n'a pas de tarif connu. */
export function estimateCostUsd(model: string, tokens: AiUsageTokens): number | null {
  const price = PRICES[normalizeModelId(model)]
  if (!price) return null
  const promptTokens = tokens.inputTokens + tokens.cacheReadTokens + tokens.cacheWriteTokens
  const long = price.longContext && promptTokens > price.longContext.aboveInputTokens
  const input = long && price.longContext ? price.longContext.input : price.input
  const output = long && price.longContext ? price.longContext.output : price.output
  const cacheRead = long
    ? input * CACHE_READ_MULTIPLIER
    : (price.cacheRead ?? input * CACHE_READ_MULTIPLIER)
  const perToken =
    tokens.inputTokens * input +
    tokens.outputTokens * output +
    tokens.cacheReadTokens * cacheRead +
    tokens.cacheWriteTokens * input * CACHE_WRITE_MULTIPLIER
  return perToken / 1_000_000
}
