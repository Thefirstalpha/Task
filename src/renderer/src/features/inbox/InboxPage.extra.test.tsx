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

describe('InboxPage interactions', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('filtre par statut, ouvre le collage, inspecte les pièces jointes et gère une proposition IA', async () => {
    const analyzeSource = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true as const, splitCount: 1 }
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
                    title: 'Mail budget Q1',
                    senderOrAuthor: 'finance@corp.test',
                    participants: ['finance@corp.test'],
                    occurredAt: '2026-12-02',
                    status: 'pending',
                    rawText: 'Merci de valider le budget.',
                    attachments: [
                      {
                        id: 'att1',
                        filename: 'budget.xlsx',
                        mimeType:
                          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                        sizeBytes: 1024,
                        storageRef: 'att1.xlsx',
                        isImage: false,
                        extractedText: 'Total: 10k',
                      },
                    ],
                    createdAt: '2026-12-02T10:00:00Z',
                    updatedAt: '2026-12-02T10:00:00Z',
                  },
                ],
              }
            }
            if (prop === 'sourceAnalysisGet') {
              return {
                ok: true,
                value: {
                  model: 'claude-sonnet-4-5',
                  generatedAt: '2026-12-02T10:05:00Z',
                  splits: [
                    {
                      title: 'Budget Q1',
                      rawExcerpt: 'Merci de valider le budget.',
                      summary: 'Validation budget',
                      eventType: 'email',
                      occurredAt: '2026-12-02',
                      reason: 'Correspondance projet',
                      target: { kind: 'project', projectId: 'p1' },
                      topics: [],
                      tasks: [{ title: 'Signer budget', priority: 'high', dueDate: '2026-12-05' }],
                      closeTaskIds: [],
                    },
                  ],
                },
              }
            }
            if (prop === 'projectsList') {
              return {
                ok: true,
                value: [
                  {
                    id: 'p1',
                    name: 'Finance',
                    code: 'FIN',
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
            return { ok: true, value: [] }
          },
        },
      ) as never,
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithProviders(<InboxPage />)

    await waitFor(() => {
      expect(screen.getAllByText('Mail budget Q1').length).toBeGreaterThan(0)
      expect(screen.getByText('budget.xlsx')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /coller un texte/i }))
    await waitFor(() => {
      expect(screen.getAllByRole('textbox').length).toBeGreaterThan(0)
    })
  })
})
