import { describe, expect, it, vi } from 'vitest'
import { callMessages } from './client'

const IMAGE = { mimeType: 'image/png', data: 'iVBORw0KGgo=' }

/** Capture le corps envoyé au fournisseur et renvoie une réponse textuelle minimale. */
function captureFetch(responseBody: unknown) {
  const calls: { url: string; body: Record<string, unknown> }[] = []
  const fetchImpl = vi.fn((url: string | URL, init?: RequestInit) => {
    calls.push({
      url: typeof url === 'string' ? url : url.toString(),
      body: JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<
        string,
        unknown
      >,
    })
    return Promise.resolve(
      new Response(JSON.stringify(responseBody), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
  }) as unknown as typeof fetch
  return { fetchImpl, calls }
}

describe('appel IA avec images', () => {
  it('Anthropic : l’image part en bloc base64 avant le texte', async () => {
    const { fetchImpl, calls } = captureFetch({ content: [{ type: 'text', text: 'ok' }] })
    await callMessages({
      baseUrl: 'https://api.example.com',
      model: 'claude-haiku-5-5',
      credential: 'k',
      system: 'sys',
      user: 'texte',
      maxTokens: 100,
      images: [IMAGE],
      fetchImpl,
      retryDelaysMs: [],
    })
    const content = (calls[0]?.body.messages as { content: unknown }[])[0]?.content as {
      type: string
      source?: { media_type: string; data: string }
      text?: string
    }[]
    expect(content[0]).toMatchObject({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: IMAGE.data },
    })
    expect(content[1]).toEqual({ type: 'text', text: 'texte' })
  })

  it('Gemini : l’image part en inlineData', async () => {
    const { fetchImpl, calls } = captureFetch({
      candidates: [{ content: { parts: [{ text: 'ok' }] } }],
    })
    await callMessages({
      provider: 'google',
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-2.5-pro',
      credential: 'AIzaTest',
      system: 'sys',
      user: 'texte',
      maxTokens: 100,
      images: [IMAGE],
      fetchImpl,
      retryDelaysMs: [],
    })
    const parts = (calls[0]?.body.contents as { parts: unknown[] }[])[0]?.parts as Record<
      string,
      unknown
    >[]
    expect(parts[0]).toEqual({ inlineData: { mimeType: 'image/png', data: IMAGE.data } })
    expect(parts[1]).toEqual({ text: 'texte' })
  })

  it('sans image, le message reste une chaîne de texte', async () => {
    const { fetchImpl, calls } = captureFetch({ content: [{ type: 'text', text: 'ok' }] })
    await callMessages({
      baseUrl: 'https://api.example.com',
      model: 'claude-haiku-5-5',
      credential: 'k',
      system: 'sys',
      user: 'texte',
      maxTokens: 100,
      fetchImpl,
      retryDelaysMs: [],
    })
    expect((calls[0]?.body.messages as { content: unknown }[])[0]?.content).toBe('texte')
  })
})
