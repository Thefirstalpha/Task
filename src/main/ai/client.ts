import type { AiAuthMode, AiFailureReason, AiProvider } from '@shared/ai/model'
import type { AiUsageTokens } from '@shared/ai/pricing'
import { logger } from '../logger'
import { redact } from '../logger/redact'

export class AiClientError extends Error {
  constructor(
    readonly reason: AiFailureReason,
    readonly detail?: string,
  ) {
    super(detail ? `${reason}: ${detail}` : reason)
    this.name = 'AiClientError'
  }
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * L'URL de base doit être en HTTPS (le jeton transite dans les en-têtes) ;
 * le HTTP n'est toléré que pour une passerelle locale (boucle locale).
 */
export function parseBaseUrl(raw: string): URL | null {
  try {
    const url = new URL(raw.trim())
    if (url.username || url.password || url.search || url.hash) return null
    if (url.protocol === 'https:') return url
    if (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)) return url
    return null
  } catch {
    return null
  }
}

export function messagesEndpoint(baseUrl: URL): string {
  const base = baseUrl.toString().replace(/\/+$/, '')
  return base.endsWith('/v1') ? `${base}/messages` : `${base}/v1/messages`
}

export function googleGenerateEndpoint(baseUrl: URL, model: string): string {
  const base = baseUrl.toString().replace(/\/+$/, '')
  const encodedModel = encodeURIComponent(model)
  const prefix = base.endsWith('/v1beta') || base.endsWith('/v1') ? base : `${base}/v1beta`
  return `${prefix}/models/${encodedModel}:generateContent`
}

export interface MessagesRequest {
  provider?: AiProvider
  authMode?: AiAuthMode
  baseUrl: string
  model: string
  credential: string
  system: string
  user: string
  maxTokens: number
  jsonMode?: boolean
  timeoutMs?: number
  retryDelaysMs?: readonly number[]
  fetchImpl?: typeof fetch
  /** Tokens facturés par le fournisseur pour cet appel (si la réponse les indique). */
  onUsage?: (usage: AiUsageTokens) => void
  /** Images jointes au message utilisateur (base64, types MIME image/*). */
  images?: readonly { mimeType: string; data: string }[]
}

function tokenCount(source: unknown, key: string): number {
  if (typeof source !== 'object' || source === null) return 0
  const value = (source as Record<string, unknown>)[key]
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0
}

/** Tokens consommés d'après le corps de réponse (`usage` Anthropic, `usageMetadata` Gemini). */
export function extractUsage(provider: AiProvider, body: unknown): AiUsageTokens | null {
  if (typeof body !== 'object' || body === null) return null
  if (provider === 'google') {
    const meta = (body as { usageMetadata?: unknown }).usageMetadata
    if (typeof meta !== 'object' || meta === null) return null
    const cached = tokenCount(meta, 'cachedContentTokenCount')
    return {
      inputTokens: Math.max(0, tokenCount(meta, 'promptTokenCount') - cached),
      // Les tokens de réflexion sont facturés comme des tokens de sortie.
      outputTokens:
        tokenCount(meta, 'candidatesTokenCount') + tokenCount(meta, 'thoughtsTokenCount'),
      cacheReadTokens: cached,
      cacheWriteTokens: 0,
    }
  }
  const usage = (body as { usage?: unknown }).usage
  if (typeof usage !== 'object' || usage === null) return null
  return {
    inputTokens: tokenCount(usage, 'input_tokens'),
    outputTokens: tokenCount(usage, 'output_tokens'),
    cacheReadTokens: tokenCount(usage, 'cache_read_input_tokens'),
    cacheWriteTokens: tokenCount(usage, 'cache_creation_input_tokens'),
  }
}

const RETRYABLE_STATUSES = new Set([429, 503, 529])
const DEFAULT_RETRY_DELAYS_MS = [1_000, 2_500] as const

function parseRetryAfterMs(header: string | null): number | null {
  if (!header) return null
  const seconds = Number(header.trim())
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(Math.max(Math.round(seconds * 1000), 200), 8_000)
  }
  return null
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Motif d'arrêt de la génération (`stop_reason` Anthropic, `finishReason` Gemini). */
export function extractStopReason(provider: AiProvider, body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null
  if (provider === 'google') {
    const candidates = (body as { candidates?: unknown }).candidates
    const first: unknown = Array.isArray(candidates) ? candidates[0] : null
    const reason =
      typeof first === 'object' && first !== null
        ? (first as { finishReason?: unknown }).finishReason
        : null
    return typeof reason === 'string' ? reason : null
  }
  const reason = (body as { stop_reason?: unknown }).stop_reason
  return typeof reason === 'string' ? reason : null
}

/** Vrai quand la réponse a été coupée faute de tokens de sortie (JSON souvent incomplet). */
export function isTruncatedStop(stopReason: string | null): boolean {
  return stopReason === 'max_tokens' || stopReason === 'MAX_TOKENS'
}

function extractAnthropicText(body: unknown): string {
  const content =
    typeof body === 'object' && body !== null ? (body as { content?: unknown }).content : null
  if (!Array.isArray(content)) throw new AiClientError('bad-response')
  return content
    .map((block: unknown) =>
      typeof block === 'object' &&
      block !== null &&
      (block as { type?: unknown }).type === 'text' &&
      typeof (block as { text?: unknown }).text === 'string'
        ? (block as { text: string }).text
        : '',
    )
    .join('')
}

function extractGoogleText(body: unknown): string {
  const candidates =
    typeof body === 'object' && body !== null ? (body as { candidates?: unknown }).candidates : null
  if (!Array.isArray(candidates) || candidates.length === 0) throw new AiClientError('bad-response')
  const first: unknown = candidates[0]
  const content =
    typeof first === 'object' && first !== null ? (first as { content?: unknown }).content : null
  const parts =
    typeof content === 'object' && content !== null ? (content as { parts?: unknown }).parts : null
  if (!Array.isArray(parts)) throw new AiClientError('bad-response')
  return parts
    .map((part: unknown) =>
      typeof part === 'object' &&
      part !== null &&
      typeof (part as { text?: unknown }).text === 'string'
        ? (part as { text: string }).text
        : '',
    )
    .join('')
}

function buildGoogleAuthHeader(credential: string, authMode: AiAuthMode): Record<string, string> {
  if (credential.startsWith('AIza')) {
    return { 'x-goog-api-key': credential }
  }
  if (authMode === 'helper' || credential.startsWith('ya29.')) {
    return { authorization: `Bearer ${credential}` }
  }
  return { 'x-goog-api-key': credential }
}

function extractErrorDetail(status: number, rawBody: string): string {
  let extracted = ''
  try {
    const parsed: unknown = JSON.parse(rawBody)
    if (typeof parsed === 'object' && parsed !== null) {
      const err = (parsed as { error?: unknown }).error
      if (
        typeof err === 'object' &&
        err !== null &&
        typeof (err as { message?: unknown }).message === 'string'
      ) {
        extracted = (err as { message: string }).message
      } else if (typeof (parsed as { message?: unknown }).message === 'string') {
        extracted = (parsed as { message: string }).message
      }
    }
  } catch {
    extracted = rawBody
  }
  const clean = redact(extracted.replace(/\s+/g, ' ').trim()).slice(0, 240)
  return clean ? `HTTP ${status} — ${clean}` : `HTTP ${status}`
}

/**
 * Appel vers le fournisseur configuré (`anthropic` Messages API ou `google` Gemini `generateContent`).
 * Aucune redirection n'est suivie afin de ne jamais transmettre la clé à un autre hôte.
 * Retourne le texte de la réponse ; ne journalise ni requête ni réponse complète.
 */
export async function callMessages(request: MessagesRequest): Promise<string> {
  const url = parseBaseUrl(request.baseUrl)
  if (!url) throw new AiClientError('not-configured', 'URL de base invalide')

  const provider: AiProvider = request.provider ?? 'anthropic'
  const endpoint =
    provider === 'google' ? googleGenerateEndpoint(url, request.model) : messagesEndpoint(url)

  const headers: Record<string, string> =
    provider === 'google'
      ? {
          'content-type': 'application/json',
          ...buildGoogleAuthHeader(request.credential, request.authMode ?? 'token'),
        }
      : {
          'content-type': 'application/json',
          'anthropic-version': '2023-06-01',
          'x-api-key': request.credential,
          authorization: `Bearer ${request.credential}`,
        }

  const payload =
    provider === 'google'
      ? {
          systemInstruction: { parts: [{ text: request.system }] },
          contents: [
            {
              role: 'user',
              parts: [
                ...(request.images ?? []).map((image) => ({
                  inlineData: { mimeType: image.mimeType, data: image.data },
                })),
                { text: request.user },
              ],
            },
          ],
          generationConfig: {
            maxOutputTokens: request.maxTokens,
            ...(request.jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }
      : {
          model: request.model,
          max_tokens: request.maxTokens,
          system: request.system,
          messages: [
            {
              role: 'user',
              content: request.images?.length
                ? [
                    ...request.images.map((image) => ({
                      type: 'image',
                      source: { type: 'base64', media_type: image.mimeType, data: image.data },
                    })),
                    { type: 'text', text: request.user },
                  ]
                : request.user,
            },
          ],
        }

  const fetchImpl = request.fetchImpl ?? fetch
  const retryDelays = request.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS
  const maxAttempts = retryDelays.length + 1
  const timeoutMs = request.timeoutMs ?? 90_000
  const startedAt = Date.now()
  let response: Response | null = null

  // Tailles uniquement : le contenu des prompts n'est jamais journalisé.
  logger.info(
    `[IA] Appel ${provider} (${request.model}) : prompt ${request.system.length + request.user.length} car., ` +
      `${request.images?.length ?? 0} image(s), max ${request.maxTokens} tokens, délai ${timeoutMs} ms.`,
  )

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
        headers,
        body: JSON.stringify(payload),
      })
    } catch (error) {
      const msg = error instanceof Error ? redact(error.message).slice(0, 200) : 'Erreur réseau'
      logger.warn(
        `[IA] Échec réseau (${provider} · ${endpoint}) après ${Date.now() - startedAt} ms : ${msg}`,
      )
      throw new AiClientError('network', msg)
    }

    if (response.ok) break

    let rawBody: string
    try {
      rawBody = (await response.text()).slice(0, 1_000)
    } catch {
      rawBody = ''
    }
    const detail = extractErrorDetail(response.status, rawBody)

    if (RETRYABLE_STATUSES.has(response.status) && attempt < retryDelays.length) {
      const delayMs =
        parseRetryAfterMs(response.headers.get('retry-after')) ?? retryDelays[attempt] ?? 1_000
      logger.warn(
        `[IA] Surcharge temporaire (${provider} · ${detail}), nouvelle tentative ${attempt + 2}/${maxAttempts} dans ${delayMs} ms…`,
      )
      await sleep(delayMs)
      continue
    }

    logger.warn(
      `[IA] ${provider} (${request.model}) sur ${endpoint} après ${Date.now() - startedAt} ms : ${detail}`,
    )
    if (response.status === 401 || response.status === 403) {
      throw new AiClientError('unauthorized', detail)
    }
    if (RETRYABLE_STATUSES.has(response.status)) {
      throw new AiClientError('overloaded', detail)
    }
    throw new AiClientError('provider-error', detail)
  }

  if (!response) throw new AiClientError('network')

  let body: unknown
  try {
    body = await response.json()
  } catch {
    logger.warn(`[IA] Réponse JSON invalide de ${provider} (${endpoint}).`)
    throw new AiClientError('bad-response', 'Réponse JSON invalide')
  }

  // Les tokens sont facturés même si la réponse est ensuite jugée inexploitable.
  const usage = extractUsage(provider, body)
  if (usage && request.onUsage) {
    try {
      request.onUsage(usage)
    } catch {
      // Le suivi de consommation ne doit jamais faire échouer l'appel.
    }
  }

  const stopReason = extractStopReason(provider, body)
  let text: string
  try {
    text = provider === 'google' ? extractGoogleText(body) : extractAnthropicText(body)
  } catch (error) {
    logger.warn(
      `[IA] Réponse sans contenu texte exploitable de ${provider} (${request.model}, arrêt : ${stopReason ?? 'inconnu'}).`,
    )
    throw error
  }
  const tokens = usage ? `${usage.inputTokens} → ${usage.outputTokens} tokens` : 'tokens inconnus'
  logger.info(
    `[IA] Réponse ${provider} (${request.model}) en ${Date.now() - startedAt} ms : ` +
      `${text.length} car., ${tokens}, arrêt : ${stopReason ?? 'inconnu'}.`,
  )
  if (isTruncatedStop(stopReason)) {
    logger.warn(
      `[IA] Réponse tronquée par ${provider} (${request.model}) : limite de ${request.maxTokens} tokens de sortie atteinte, le JSON risque d'être incomplet.`,
    )
  }
  if (!text.trim()) {
    logger.warn(`[IA] Réponse vide de ${provider} (${request.model}).`)
    throw new AiClientError('bad-response', 'Réponse textuelle vide')
  }
  return text
}
