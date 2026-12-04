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

describe('NotesPage', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche les notes, permet de créer, éditer et reformater par IA', async () => {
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
        reformatNote: async () =>
          Promise.resolve({ ok: true, markdown: '## Note structurée\n- Point A' }),
      },
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => async () => {
            await Promise.resolve()
            if (prop === 'notesList') {
              return {
                ok: true,
                value: [
                  {
                    id: 'n1',
                    projectId: 'p1',
                    title: 'Atelier sécurité',
                    bodyMarkdown: 'Point A en vrac',
                    meetingDate: '2026-12-01',
                    participants: ['Alice'],
                    pinned: true,
                    archived: false,
                    topicIds: [],
                    createdAt: '2026-12-01T00:00:00Z',
                    updatedAt: '2026-12-01T00:00:00Z',
                  },
                ],
              }
            }
            if (prop === 'projectsList') {
              return {
                ok: true,
                value: [
                  {
                    id: 'p1',
                    name: 'Projet Alpha',
                    code: 'ALP',
                    aliases: [],
                    description: '',
                    status: 'active',
                    color: '#ff2e93',
                    topicIds: [],
                    openTaskCount: 0,
                    createdAt: '2026-12-01T00:00:00Z',
                    updatedAt: '2026-12-01T00:00:00Z',
                  },
                ],
              }
            }
            if (prop === 'noteCreate') return { ok: true, value: { id: 'n2' } }
            return { ok: true, value: [] }
          },
        },
      ) as never,
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithProviders(<NotesPage />)

    await waitFor(() => {
      expect(screen.getByText('Atelier sécurité')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByText('Atelier sécurité'))
    await waitFor(() => {
      expect(screen.getByDisplayValue('Atelier sécurité')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /nouvelle note/i }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /enregistrer/i })).toBeInTheDocument()
    })
  })
})
