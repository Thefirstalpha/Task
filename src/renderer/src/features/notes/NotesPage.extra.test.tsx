import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import NotesPage from './NotesPage'

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('NotesPage editing & AI reformat', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('enregistre une note modifiée et applique un reformatage IA', async () => {
    const noteUpdate = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true, value: null }
    })
    const reformatNote = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true as const, markdown: '## Structuré\n- Point 1' }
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
        planChatAction: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        generateBriefing: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        proposeProjectDocs: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        reformatNote,
      },
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => {
            if (prop === 'noteUpdate') return noteUpdate
            return async () => {
              await Promise.resolve()
              if (prop === 'notesList') {
                return {
                  ok: true,
                  value: [
                    {
                      id: 'n1',
                      projectId: 'p1',
                      title: 'Compte-rendu COPIL',
                      bodyMarkdown: 'Point 1 en vrac',
                      meetingDate: '2026-12-01',
                      participants: ['Alice'],
                      pinned: false,
                      archived: false,
                      topicIds: [],
                      createdAt: '2026-12-01T00:00:00Z',
                      updatedAt: '2026-12-01T00:00:00Z',
                    },
                  ],
                }
              }
              return { ok: true, value: [] }
            }
          },
        },
      ) as never,
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithProviders(<NotesPage />)

    await waitFor(() => {
      expect(screen.getByText('Compte-rendu COPIL')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByText('Compte-rendu COPIL'))
    await waitFor(() => {
      expect(screen.getByDisplayValue('Compte-rendu COPIL')).toBeInTheDocument()
    })

    const reformatBtn = screen.getByRole('button', { name: /reformater avec l’ia/i })
    await waitFor(() => expect(reformatBtn).toBeEnabled())
    fireEvent.click(reformatBtn)

    await waitFor(() => {
      expect(reformatNote).toHaveBeenCalled()
      expect(screen.getByRole('button', { name: /appliquer au brouillon/i })).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /appliquer au brouillon/i }))
    fireEvent.click(screen.getByRole('button', { name: /enregistrer/i }))

    await waitFor(() => {
      expect(noteUpdate).toHaveBeenCalled()
    })
  })
})
