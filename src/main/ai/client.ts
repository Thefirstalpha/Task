import type { AiAuthMode, AiFailureReason, AiProvider } from '@shared/ai/model'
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
          contents: [{ role: 'user', parts: [{ text: request.user }] }],
          generationConfig: {
            maxOutputTokens: request.maxTokens,
            ...(request.jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }
      : {
          model: request.model,
          max_tokens: request.maxTokens,
          system: request.system,
          messages: [{ role: 'user', content: request.user }],
        }

  const fetchImpl = request.fetchImpl ?? fetch
  const retryDelays = request.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS
  const maxAttempts = retryDelays.length + 1
  let response: Response | null = null

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(request.timeoutMs ?? 90_000),
        headers,
        body: JSON.stringify(payload),
      })
    } catch (error) {
      const msg = error instanceof Error ? redact(error.message).slice(0, 200) : 'Erreur réseau'
      logger.warn(`[IA] Échec réseau (${provider} · ${endpoint}) : ${msg}`)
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

    logger.warn(`[IA] ${provider} (${request.model}) sur ${endpoint} : ${detail}`)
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

  const text = provider === 'google' ? extractGoogleText(body) : extractAnthropicText(body)
  if (!text.trim()) {
    logger.warn(`[IA] Réponse vide de ${provider} (${request.model}).`)
    throw new AiClientError('bad-response', 'Réponse textuelle vide')
  }
  return text
}
