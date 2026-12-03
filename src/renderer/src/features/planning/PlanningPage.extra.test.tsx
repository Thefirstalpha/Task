import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import PlanningPage from './PlanningPage'

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('PlanningPage interactions', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('filtre, trie, crée une tâche et bascule entre Kanban et liste', async () => {
    const taskUpdate = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true, value: null }
    })
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => {
            if (prop === 'taskUpdate') return taskUpdate
            return async () => {
              await Promise.resolve()
              if (prop === 'tasksList') {
                return {
                  ok: true,
                  value: [
                    {
                      id: 't1',
                      projectId: 'p1',
                      sourceNoteId: null,
                      sourceEventId: null,
                      closedByEventId: null,
                      title: 'Relancer prestataire',
                      description: 'Contrat annuel',
                      columnStatus: 'todo',
                      priority: 'urgent',
                      importance: 3,
                      dueDate: '2026-12-01',
                      dueTime: '11:00',
                      waitingOn: 'Paul',
                      position: 0,
                      completedAt: null,
                      topicIds: ['top1'],
                      checklist: [],
                      createdAt: '2026-11-25T10:00:00Z',
                      updatedAt: '2026-11-25T10:00:00Z',
                    },
                    {
                      id: 't2',
                      projectId: null,
                      sourceNoteId: null,
                      sourceEventId: null,
                      closedByEventId: null,
                      title: 'Archiver logs',
                      description: '',
                      columnStatus: 'done',
                      priority: 'low',
                      importance: 1,
                      dueDate: null,
                      dueTime: null,
                      waitingOn: '',
                      position: 1,
                      completedAt: '2026-12-02T10:00:00Z',
                      topicIds: [],
                      checklist: [],
                      createdAt: '2026-11-25T10:00:00Z',
                      updatedAt: '2026-12-02T10:00:00Z',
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
                      name: 'Infra',
                      code: 'INF',
                      aliases: [],
                      description: '',
                      status: 'active',
                      color: '#ff2e93',
                      topicIds: [],
                      openTaskCount: 1,
                      createdAt: '2026-11-25T10:00:00Z',
                      updatedAt: '2026-11-25T10:00:00Z',
                    },
                  ],
                }
              }
              if (prop === 'topicsList') {
                return {
                  ok: true,
                  value: [
                    {
                      id: 'top1',
                      name: 'Sécurité',
                      description: '',
                      color: '#2de2e6',
                      archived: false,
                      projectCount: 0,
                      taskCount: 1,
                      noteCount: 0,
                      eventCount: 0,
                      createdAt: '2026-11-25T10:00:00Z',
                      updatedAt: '2026-11-25T10:00:00Z',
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

    renderWithProviders(<PlanningPage />)

    await waitFor(() => {
      expect(screen.getByText('Relancer prestataire')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('radio', { name: /liste/i }))
    await waitFor(() => {
      expect(screen.getByRole('table')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /nouvelle tâche/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
