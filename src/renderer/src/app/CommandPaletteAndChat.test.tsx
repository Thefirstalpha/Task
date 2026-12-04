import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../test/fake-api'
import AiChatBubble from './AiChatBubble'
import CommandPaletteDialog from './CommandPaletteDialog'

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('CommandPaletteDialog & AiChatBubble', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('recherche dans la palette de commandes et interagit avec la bulle IA', async () => {
    const planChatAction = vi.fn(async () => {
      await Promise.resolve()
      return {
        ok: true as const,
        plan: {
          reply: 'Tout est à jour.',
          summary: 'Tout est à jour.',
          model: 'claude-sonnet-4-5',
          generatedAt: '2026-12-03T10:00:00Z',
          operations: [],
        },
      }
    })
    const { api } = createFakeTaskApi({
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
        analyzeSource: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        extractSource: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        planSourceImpact: async () =>
          Promise.resolve({ ok: false as const, reason: 'disabled' as const }),
        planChatAction,
        generateBriefing: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        proposeProjectDocs: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        reformatNote: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
      },
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => async () => {
            await Promise.resolve()
            if (prop === 'workspaceSearch') {
              return {
                ok: true,
                value: [
                  {
                    kind: 'project',
                    id: 'p1',
                    title: 'Migration ERP',
                    subtitle: 'ERP',
                    snippet: 'Bascule Q4',
                    projectId: 'p1',
                  },
                ],
              }
            }
            return { ok: true, value: [] }
          },
        },
      ) as never,
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })

    const onClose = vi.fn()
    const { rerender } = renderWithProviders(
      <>
        <CommandPaletteDialog open onClose={onClose} />
        <AiChatBubble />
      </>,
    )

    const searchInput = screen.getByLabelText('Rechercher dans Task')
    fireEvent.change(searchInput, { target: { value: 'ERP' } })
    await waitFor(() => {
      expect(screen.getByText('Migration ERP')).toBeInTheDocument()
    })

    rerender(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <Router>
          <CommandPaletteDialog open={false} onClose={onClose} />
          <AiChatBubble />
        </Router>
      </QueryClientProvider>,
    )

    const toggleBtn = screen.getByRole('button', { name: /ouvrir la bulle ia/i })
    fireEvent.click(toggleBtn)

    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument()
    })

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Résumé ?' },
    })
    fireEvent.click(screen.getByRole('button', { name: /envoyer/i }))
    await waitFor(() => {
      expect(planChatAction).toHaveBeenCalled()
      expect(screen.getByText('Tout est à jour.')).toBeInTheDocument()
    })
  })
})
