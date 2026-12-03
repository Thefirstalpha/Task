import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import TransversePage from './TransversePage'

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('TransversePage', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche les axes transverses et la vue croisée d’un axe', async () => {
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => async () => {
            await Promise.resolve()
            if (prop === 'topicsList') {
              return {
                ok: true,
                value: [
                  {
                    id: 'top1',
                    name: 'Sécurité',
                    description: 'Audits et durcissement',
                    color: '#ff2e93',
                    archived: false,
                    projectCount: 1,
                    taskCount: 1,
                    noteCount: 0,
                    eventCount: 0,
                    createdAt: '2026-12-01T00:00:00Z',
                    updatedAt: '2026-12-01T00:00:00Z',
                  },
                ],
              }
            }
            if (prop === 'topicCrossView') {
              return {
                ok: true,
                value: {
                  topic: {
                    id: 'top1',
                    name: 'Sécurité',
                    description: 'Audits et durcissement',
                    color: '#ff2e93',
                    archived: false,
                    projectCount: 1,
                    taskCount: 1,
                    noteCount: 0,
                    eventCount: 0,
                    createdAt: '2026-12-01T00:00:00Z',
                    updatedAt: '2026-12-01T00:00:00Z',
                  },
                  projects: [
                    {
                      id: 'p1',
                      name: 'Projet Alpha',
                      code: 'ALP',
                      aliases: [],
                      description: '',
                      status: 'active',
                      color: '#2de2e6',
                      topicIds: ['top1'],
                      openTaskCount: 1,
                      createdAt: '2026-12-01T00:00:00Z',
                      updatedAt: '2026-12-01T00:00:00Z',
                    },
                  ],
                  events: [],
                  notes: [],
                  tasks: [
                    {
                      id: 't1',
                      projectId: 'p1',
                      projectName: 'Projet Alpha',
                      sourceNoteId: null,
                      sourceEventId: null,
                      closedByEventId: null,
                      title: 'Auditer VPN',
                      description: '',
                      columnStatus: 'todo',
                      priority: 'high',
                      importance: 3,
                      dueDate: null,
                      dueTime: null,
                      waitingOn: '',
                      position: 0,
                      completedAt: null,
                      topicIds: ['top1'],
                      checklist: [],
                      createdAt: '2026-12-01T00:00:00Z',
                      updatedAt: '2026-12-01T00:00:00Z',
                    },
                  ],
                },
              }
            }
            return { ok: true, value: [] }
          },
        },
      ) as never,
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithProviders(<TransversePage />)

    await waitFor(() => {
      expect(screen.getAllByText('Sécurité').length).toBeGreaterThan(0)
    })

    expect(screen.getByText('Tâches autonomes (hors projet)')).toBeInTheDocument()
    expect(screen.getByText('Notes autonomes (hors projet)')).toBeInTheDocument()
  })
})
