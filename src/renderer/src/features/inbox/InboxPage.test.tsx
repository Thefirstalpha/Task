import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import InboxPage from './InboxPage'

describe('InboxPage', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche la source sélectionnée et permet le découpage manuel en plusieurs sujets', async () => {
    const commitCalls: unknown[] = []
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => async (input: unknown) => {
            await Promise.resolve()
            if (prop === 'sourcesList') {
              return {
                ok: true,
                value: [
                  {
                    id: '019abcde-0000-7000-8000-000000000020',
                    kind: 'email',
                    title: 'Point hebdo Alpha & relance',
                    senderOrAuthor: 'Paul <paul@example.com>',
                    participants: ['Paul <paul@example.com>'],
                    occurredAt: '2026-11-24',
                    rawText: 'Sujet 1 validé. Penser à relancer Yannick.',
                    contentHash: 'c'.repeat(64),
                    externalRef: '<m@example.com>',
                    status: 'pending',
                    attachments: [],
                    createdAt: '2026-11-24T10:00:00Z',
                    updatedAt: '2026-11-24T10:00:00Z',
                  },
                ],
              }
            }
            if (prop === 'projectsList') {
              return {
                ok: true,
                value: [
                  {
                    id: '019abcde-0000-7000-8000-000000000021',
                    name: 'Projet Alpha',
                    code: 'ALP',
                    aliases: [],
                    description: '',
                    status: 'active',
                    color: '#dd2a80',
                    topicIds: [],
                    openTaskCount: 0,
                    noteCount: 0,
                    eventCount: 0,
                    createdAt: '2026-11-24T10:00:00Z',
                    updatedAt: '2026-11-24T10:00:00Z',
                  },
                ],
              }
            }
            if (prop === 'topicsList') {
              return { ok: true, value: [] }
            }
            if (prop === 'sourceCommitManual') {
              commitCalls.push(input)
              return {
                ok: true,
                value: {
                  eventIds: ['019abcde-0000-7000-8000-000000000030'],
                  noteIds: [],
                  taskIds: [],
                },
              }
            }
            return { ok: true, value: null }
          },
        },
      ) as ReturnType<typeof createFakeTaskApi>['api']['workspace'],
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })
    const client = new QueryClient()

    render(
      <QueryClientProvider client={client}>
        <Router>
          <InboxPage />
        </Router>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Classement & découpage manuel')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Découper/i }))
    expect(screen.getByText('Sujet 1 sur 2')).toBeInTheDocument()
    expect(screen.getByText('Sujet 2 sur 2')).toBeInTheDocument()
    expect(commitCalls).toHaveLength(0)
  })
})
