import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import InboxPage from './InboxPage'

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('InboxPage paste, filters & AI analyze', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('colle du texte brut, change de filtre et lance une analyse IA', async () => {
    const analyzeSource = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true as const, splitCount: 1 }
    })
    const stageClipboardPayload = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true as const, sourceId: 's-new', duplicateOfId: null }
    })

    const { api } = createFakeTaskApi({
      ingestion: {
        ...createFakeTaskApi().api.ingestion,
        stageClipboardPayload,
      },
      ai: {
        getConfig: async () =>
          Promise.resolve({
            enabled: true,
            provider: 'anthropic',
            baseUrl: 'https://api.anthropic.com',
            model: 'claude-sonnet-4-5',
            authMode: 'token',
            tokenConfigured: true,
            helperCommand: '',
            helperSource: 'claude-settings',
            ready: true,
            secureStorageAvailable: true,
          }),
        updateConfig: async () => Promise.resolve({ ok: false, reason: 'invalid-url' }),
        detectClaudeHelper: async () => Promise.resolve({ found: false, command: '', baseUrl: '' }),
        testConnection: async () => Promise.resolve({ ok: true }),
        analyzeSource,
        extractSource: async () => Promise.resolve({ ok: true as const, itemCount: 0 }),
        planSourceImpact: async () =>
          Promise.resolve({ ok: false as const, reason: 'disabled' as const }),
        planChatAction: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        generateBriefing: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        proposeProjectDocs: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        reformatNote: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
      },
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => async () => {
            await Promise.resolve()
            if (prop === 'sourcesList') {
              return {
                ok: true,
                value: [
                  {
                    id: 's1',
                    kind: 'email',
                    title: 'Note COPIL',
                    senderOrAuthor: 'bob@corp.test',
                    participants: [],
                    occurredAt: '2026-12-03',
                    status: 'pending',
                    rawText: 'Point à traiter',
                    attachments: [],
                    createdAt: '2026-12-03T10:00:00Z',
                    updatedAt: '2026-12-03T10:00:00Z',
                  },
                ],
              }
            }
            if (prop === 'sourceAnalysisGet') return { ok: true, value: null }
            return { ok: true, value: [] }
          },
        },
      ) as never,
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithProviders(<InboxPage />)

    await waitFor(() => {
      expect(screen.getAllByText('Note COPIL').length).toBeGreaterThan(0)
    })

    const analyzeBtn = screen.getByRole('button', { name: /analyser avec l’ia/i })
    await waitFor(() => {
      expect(analyzeBtn).toBeEnabled()
    })
    fireEvent.click(analyzeBtn)
    await waitFor(() => {
      expect(analyzeSource).toHaveBeenCalledWith({ sourceId: 's1' })
    })

    fireEvent.click(screen.getByRole('radio', { name: /classés/i }))
    fireEvent.click(screen.getByRole('radio', { name: /archivés/i }))
    fireEvent.click(screen.getByRole('radio', { name: /à classer/i }))

    fireEvent.click(screen.getByRole('button', { name: /coller un texte/i }))
    const pasteArea = screen.getByPlaceholderText(/colle ici un message teams/i)
    fireEvent.change(pasteArea, { target: { value: 'Extrait collé test' } })
    fireEvent.click(screen.getByRole('button', { name: /ingérer l’extrait/i }))

    await waitFor(() => {
      expect(stageClipboardPayload).toHaveBeenCalled()
    })
  })
})
