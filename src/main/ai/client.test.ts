import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import {
  AiClientError,
  callMessages,
  googleGenerateEndpoint,
  messagesEndpoint,
  parseBaseUrl,
  extractStopReason,
  extractUsage,
  isTruncatedStop,
} from './client'

interface Seen {
  headers: IncomingMessage['headers']
  url: string
  body: Record<string, unknown>
}

describe('client API Messages', () => {
  let server: Server | null = null

  afterEach(async () => {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
    server = null
  })

  async function start(
    respond: (seen: Seen) => { status: number; body: unknown },
  ): Promise<{ baseUrl: string; seen: Seen[] }> {
    const seen: Seen[] = []
    server = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        const entry: Seen = {
          headers: req.headers,
          url: req.url ?? '',
          body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>,
        }
        seen.push(entry)
        const { status, body } = respond(entry)
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify(body))
      })
    })
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
    const addr = server.address() as AddressInfo | null
    if (!addr) throw new Error('Adresse serveur indisponible')
    return { baseUrl: `http://127.0.0.1:${addr.port}`, seen }
  }

  it('lit le motif d’arrêt et détecte une réponse tronquée faute de tokens', () => {
    expect(extractStopReason('anthropic', { stop_reason: 'max_tokens' })).toBe('max_tokens')
    expect(extractStopReason('google', { candidates: [{ finishReason: 'MAX_TOKENS' }] })).toBe(
      'MAX_TOKENS',
    )
    expect(extractStopReason('anthropic', {})).toBeNull()
    expect(isTruncatedStop('max_tokens')).toBe(true)
    expect(isTruncatedStop('MAX_TOKENS')).toBe(true)
    expect(isTruncatedStop('end_turn')).toBe(false)
    expect(isTruncatedStop(null)).toBe(false)
  })

  it('n’accepte que HTTPS, ou HTTP vers la boucle locale', () => {
    expect(parseBaseUrl('https://api.anthropic.com')).not.toBeNull()
    expect(parseBaseUrl('http://localhost:8080')).not.toBeNull()
    expect(parseBaseUrl('http://api.example.com')).toBeNull()
    expect(parseBaseUrl('https://user:pass@api.example.com')).toBeNull()
    expect(parseBaseUrl('pas une url')).toBeNull()
    expect(messagesEndpoint(new URL('https://gw.example.com/v1/'))).toBe(
      'https://gw.example.com/v1/messages',
    )
    expect(messagesEndpoint(new URL('https://gw.example.com'))).toBe(
      'https://gw.example.com/v1/messages',
    )
    expect(
      googleGenerateEndpoint(
        new URL('https://generativelanguage.googleapis.com'),
        'gemini-2.5-flash',
      ),
    ).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    )
  })

  it('envoie la clé dans x-api-key et Authorization et lit le texte de la réponse', async () => {
    const { baseUrl, seen } = await start(() => ({
      status: 200,
      body: {
        content: [
          { type: 'text', text: '{"ok":' },
          { type: 'text', text: 'true}' },
        ],
      },
    }))
    const text = await callMessages({
      baseUrl,
      model: 'test-model',
      credential: 'secret-key',
      system: 'sys',
      user: 'usr',
      maxTokens: 10,
    })
    expect(text).toBe('{"ok":true}')
    expect(seen[0]?.url).toBe('/v1/messages')
    expect(seen[0]?.headers['x-api-key']).toBe('secret-key')
    expect(seen[0]?.headers.authorization).toBe('Bearer secret-key')
    expect(seen[0]?.headers['anthropic-version']).toBe('2023-06-01')
    expect(seen[0]?.body).toMatchObject({ model: 'test-model', max_tokens: 10, system: 'sys' })
  })

  it('traduit les erreurs du fournisseur en raisons exploitables', async () => {
    const base = { model: 'm', credential: 'k', system: 's', user: 'u', maxTokens: 1 }
    const unauthorized = await start(() => ({ status: 401, body: {} }))
    await expect(callMessages({ ...base, baseUrl: unauthorized.baseUrl })).rejects.toMatchObject({
      reason: 'unauthorized',
    })
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))

    const broken = await start(() => ({
      status: 400,
      body: { error: { message: 'Model not found for AIzaSecretKey1234567890abcd' } },
    }))
    await expect(callMessages({ ...base, baseUrl: broken.baseUrl })).rejects.toMatchObject({
      reason: 'provider-error',
      detail: 'HTTP 400 — Model not found for [clé-api]',
    })

    await expect(
      callMessages({ ...base, baseUrl: 'http://api.example.com' }),
    ).rejects.toBeInstanceOf(AiClientError)
  })

  it('supporte Google Gemini (x-goog-api-key pour clé API et Bearer pour helper OAuth)', async () => {
    const { baseUrl, seen } = await start(() => ({
      status: 200,
      body: {
        candidates: [{ content: { parts: [{ text: '{"splits":[]}' }] } }],
      },
    }))

    const resKey = await callMessages({
      provider: 'google',
      authMode: 'token',
      baseUrl,
      model: 'gemini-2.5-flash',
      credential: 'AIzaTestKey123',
      system: 'sys',
      user: 'usr',
      maxTokens: 128,
      jsonMode: true,
    })
    expect(resKey).toBe('{"splits":[]}')
    expect(seen[0]?.url).toBe('/v1beta/models/gemini-2.5-flash:generateContent')
    expect(seen[0]?.headers['x-goog-api-key']).toBe('AIzaTestKey123')
    expect(seen[0]?.headers.authorization).toBeUndefined()
    expect(seen[0]?.body).toMatchObject({
      generationConfig: { maxOutputTokens: 128, responseMimeType: 'application/json' },
    })

    await callMessages({
      provider: 'google',
      authMode: 'helper',
      baseUrl,
      model: 'gemini-2.5-pro',
      credential: 'ya29.oauth-token',
      system: 'sys',
      user: 'usr',
      maxTokens: 16,
    })
    expect(seen[1]?.headers.authorization).toBe('Bearer ya29.oauth-token')
    expect(seen[1]?.headers['x-goog-api-key']).toBeUndefined()
  })

  it('réessaie automatiquement sur HTTP 503 puis remonte overloaded si la surcharge persiste', async () => {
    let attempts = 0
    const { baseUrl } = await start(() => {
      attempts += 1
      if (attempts === 1) {
        return { status: 503, body: { error: { message: 'High demand' } } }
      }
      return { status: 200, body: { content: [{ type: 'text', text: 'ok' }] } }
    })

    const okAfterRetry = await callMessages({
      baseUrl,
      model: 'm',
      credential: 'k',
      system: 's',
      user: 'u',
      maxTokens: 16,
      retryDelaysMs: [10, 10],
    })
    expect(okAfterRetry).toBe('ok')
    expect(attempts).toBe(2)

    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
    const alwaysBusy = await start(() => ({
      status: 503,
      body: { error: { message: 'This model is currently experiencing high demand.' } },
    }))
    await expect(
      callMessages({
        baseUrl: alwaysBusy.baseUrl,
        model: 'm',
        credential: 'k',
        system: 's',
        user: 'u',
        maxTokens: 16,
        retryDelaysMs: [10, 10],
      }),
    ).rejects.toMatchObject({ reason: 'overloaded' })
  })
})

describe('extractUsage', () => {
  it('lit les compteurs Anthropic, y compris cache', () => {
    expect(
      extractUsage('anthropic', {
        usage: {
          input_tokens: 10,
          output_tokens: 4,
          cache_read_input_tokens: 7,
          cache_creation_input_tokens: 3,
        },
      }),
    ).toEqual({ inputTokens: 10, outputTokens: 4, cacheReadTokens: 7, cacheWriteTokens: 3 })
  })

  it('lit les compteurs Gemini et compte la réflexion en sortie', () => {
    expect(
      extractUsage('google', {
        usageMetadata: {
          promptTokenCount: 100,
          cachedContentTokenCount: 40,
          candidatesTokenCount: 5,
          thoughtsTokenCount: 20,
        },
      }),
    ).toEqual({ inputTokens: 60, outputTokens: 25, cacheReadTokens: 40, cacheWriteTokens: 0 })
  })

  it('renvoie null sans compteurs', () => {
    expect(extractUsage('anthropic', { content: [] })).toBeNull()
  })
})
