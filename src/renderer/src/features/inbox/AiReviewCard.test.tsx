import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import { AiAnalysisPanel } from './AiReviewCard'

describe('AiAnalysisPanel', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche la proposition IA et transmet la validation humaine modifiée', async () => {
    const commitMock = vi.fn(async () => {
      await Promise.resolve()
      return {
        ok: true as const,
        value: {
          eventIds: ['019abcde-0000-7000-8000-000000000091'],
          noteIds: [],
          taskIds: ['019abcde-0000-7000-8000-000000000092'],
          projectIds: [],
          closedTaskIds: ['019abcde-0000-7000-8000-000000000050'],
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
        analyzeSource: async () => Promise.resolve({ ok: true, splitCount: 1 }),
        extractSource: async () => Promise.resolve({ ok: true, itemCount: 0 }),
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
          get: (_target, prop) => {
            if (prop === 'sourceCommitManual') return commitMock
            return async () => {
              await Promise.resolve()
              if (prop === 'sourceAnalysisGet') {
                return {
                  ok: true,
                  value: {
                    model: 'claude-sonnet-4-5',
                    generatedAt: '2026-11-25T10:00:00.000Z',
                    splits: [
                      {
                        title: 'Validation Okta',
                        rawExcerpt: 'Okta validé par Paul.',
                        summary: 'Architecture Okta validée.',
                        eventType: 'email',
                        occurredAt: '2026-11-25',
                        reason: 'Alias Okta détecté',
                        target: {
                          kind: 'project',
                          projectId: '019abcde-0000-7000-8000-000000000010',
                        },
                        topicIds: [],
                        tasks: [
                          {
                            title: 'Envoyer compte-rendu',
                            description: '',
                            priority: 'high',
                            dueDate: '2026-11-28',
                          },
                        ],
                        closeTaskIds: ['019abcde-0000-7000-8000-000000000050'],
                      },
                    ],
                  },
                }
              }
              if (prop === 'tasksList') {
                return {
                  ok: true,
                  value: [
                    {
                      id: '019abcde-0000-7000-8000-000000000050',
                      projectId: '019abcde-0000-7000-8000-000000000010',
                      sourceNoteId: null,
                      sourceEventId: null,
                      closedByEventId: null,
                      title: 'Attendre retour Paul',
                      description: '',
                      columnStatus: 'waiting',
                      priority: 'medium',
                      importance: 2,
                      dueDate: null,
                      waitingOn: 'Paul',
                      position: 0,
                      completedAt: null,
                      topicIds: [],
                      checklist: [],
                      createdAt: '2026-11-24T10:00:00Z',
                      updatedAt: '2026-11-24T10:00:00Z',
                    },
                  ],
                }
              }
              return { ok: true, value: null }
            }
          },
        },
      ) as ReturnType<typeof createFakeTaskApi>['api']['workspace'],
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })
    const onCommitted = vi.fn()
    const client = new QueryClient()

    render(
      <QueryClientProvider client={client}>
        <Router>
          <AiAnalysisPanel
            source={{
              id: '019abcde-0000-7000-8000-000000000001',
              kind: 'email',
              title: 'Re: Validation Okta',
              senderOrAuthor: 'Paul',
              participants: ['Paul'],
              occurredAt: '2026-11-25',
              rawText: 'Okta validé par Paul.',
              contentHash: 'e'.repeat(64),
              externalRef: '',
              status: 'pending',
              attachments: [],
              createdAt: '2026-11-25T10:00:00Z',
              updatedAt: '2026-11-25T10:00:00Z',
            }}
            projects={[
              {
                id: '019abcde-0000-7000-8000-000000000010',
                name: 'Migration IAM',
                code: 'IAM',
                aliases: ['Okta'],
                description: '',
                status: 'active',
                color: '#dd2a80',
                topicIds: [],
                openTaskCount: 1,
                noteCount: 0,
                eventCount: 0,
                createdAt: '2026-11-24T10:00:00Z',
                updatedAt: '2026-11-24T10:00:00Z',
              },
            ]}
            topics={[]}
            onCommitted={onCommitted}
          />
        </Router>
      </QueryClientProvider>,
    )

    expect(await screen.findByText(/1 sujet proposé par claude-sonnet-4-5/)).toBeInTheDocument()
    expect(screen.getByText('Clôturer : Attendre retour Paul')).toBeInTheDocument()

    // Validation principale : classement + post-actions (ADR-028).
    fireEvent.click(screen.getByRole('button', { name: /Valider la proposition \(1 sujet\)/ }))
    await waitFor(() => expect(commitMock).toHaveBeenCalledTimes(1))
    expect(onCommitted).toHaveBeenCalledTimes(1)
    expect(onCommitted.mock.calls[0]?.[2]).toBe(true)

    // Validation secondaire : classement seul.
    fireEvent.click(screen.getByRole('button', { name: 'Valider sans post-action' }))
    await waitFor(() => expect(commitMock).toHaveBeenCalledTimes(2))
    expect(onCommitted.mock.calls[1]?.[2]).toBe(false)
  })
})
