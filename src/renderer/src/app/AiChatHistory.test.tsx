import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import type { AiConversation } from '@shared/ai/conversation'
import { createFakeTaskApi } from '../test/fake-api'
import AiChatBubble from './AiChatBubble'

const PAST: AiConversation = {
  id: '019abcde-0000-7000-8000-000000000040',
  title: 'Backlog DDI par domaine',
  projectId: null,
  messageCount: 2,
  createdAt: '2026-12-02T10:00:00.000Z',
  updatedAt: '2026-12-02T10:05:00.000Z',
  messages: [
    { role: 'user', content: 'Backlog DDI par domaine' },
    { role: 'assistant', content: 'Voici les domaines : IPAM, DHCP, DNS.' },
  ],
}

describe('historique des discussions de la bulle IA', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('enregistre la discussion en cours, puis rouvre une discussion passée', async () => {
    const calls: Array<[string, unknown]> = []
    const base = createFakeTaskApi().api
    const { api } = createFakeTaskApi({
      ai: {
        ...base.ai,
        getConfig: async () => ({ ...(await base.ai.getConfig()), enabled: true, ready: true }),
        planChatAction: async () =>
          Promise.resolve({
            ok: true,
            plan: { model: 'm', generatedAt: '', summary: 'Réponse de l’IA', operations: [] },
          }),
      },
      workspace: new Proxy(
        {},
        {
          get: (_target, prop: string) => async (input: unknown) => {
            await Promise.resolve()
            calls.push([prop, input])
            if (prop === 'aiConversationsList') return { ok: true, value: [PAST] }
            if (prop === 'aiConversationGet') return { ok: true, value: PAST }
            if (prop === 'aiConversationSave' || prop === 'aiConversationDelete') {
              return { ok: true, value: null }
            }
            return { ok: true, value: [] }
          },
        },
      ) as never,
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <Router>
          <AiChatBubble />
        </Router>
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: /ouvrir la bulle ia/i }))
    const input = await screen.findByRole('textbox')
    fireEvent.change(input, { target: { value: 'Quelles sont mes priorités ?' } })
    fireEvent.click(screen.getByRole('button', { name: /envoyer/i }))

    await waitFor(() => {
      const saves = calls.filter(([method]) => method === 'aiConversationSave')
      expect(saves.at(-1)?.[1]).toMatchObject({
        title: 'Quelles sont mes priorités ?',
        messages: [
          { role: 'user', content: 'Quelles sont mes priorités ?' },
          { role: 'assistant', content: 'Réponse de l’IA' },
        ],
      })
    })
    const savedIds = new Set(
      calls
        .filter(([method]) => method === 'aiConversationSave')
        .map(([, payload]) => (payload as { id: string }).id),
    )
    // Une seule discussion : le même identifiant à chaque enregistrement.
    expect(savedIds.size).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: 'Historique des discussions' }))
    fireEvent.click(await screen.findByText('Backlog DDI par domaine'))
    expect(await screen.findByText('Voici les domaines : IPAM, DHCP, DNS.')).toBeInTheDocument()
    expect(screen.queryByText('Réponse de l’IA')).not.toBeInTheDocument()

    // Rouvrir une discussion ne la réenregistre pas (sa date de mise à jour ne bouge pas).
    const savesBefore = calls.filter(([method]) => method === 'aiConversationSave').length
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(calls.filter(([method]) => method === 'aiConversationSave')).toHaveLength(savesBefore)
  })
})
