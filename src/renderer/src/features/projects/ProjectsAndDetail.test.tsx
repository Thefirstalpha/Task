import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Route, Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { createFakeTaskApi } from '../../test/fake-api'
import ProjectDetailPage from './ProjectDetailPage'
import ProjectsPage from './ProjectsPage'

function renderWithRouter(ui: React.ReactNode, path = '/projects') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { hook } = memoryLocation({ path, static: true })
  return render(
    <QueryClientProvider client={client}>
      <Router hook={hook}>{ui}</Router>
    </QueryClientProvider>,
  )
}

function makeWorkspaceProxy() {
  return new Proxy(
    {},
    {
      get: (_target, prop) => async () => {
        await Promise.resolve()
        if (prop === 'projectsList') {
          return {
            ok: true,
            value: [
              {
                id: 'p1',
                name: 'Migration ERP',
                code: 'ERP',
                aliases: ['SAP'],
                description: 'Bascule Q4',
                status: 'active',
                color: '#ff2e93',
                topicIds: ['top1'],
                openTaskCount: 1,
                createdAt: '2026-12-01T00:00:00Z',
                updatedAt: '2026-12-01T00:00:00Z',
              },
            ],
          }
        }
        if (prop === 'projectGet') {
          return {
            ok: true,
            value: {
              id: 'p1',
              name: 'Migration ERP',
              code: 'ERP',
              aliases: ['SAP'],
              description: 'Bascule Q4',
              status: 'active',
              color: '#ff2e93',
              topicIds: ['top1'],
              openTaskCount: 1,
              createdAt: '2026-12-01T00:00:00Z',
              updatedAt: '2026-12-01T00:00:00Z',
            },
          }
        }
        if (prop === 'projectTimeline') {
          return {
            ok: true,
            value: [
              {
                kind: 'event',
                id: 'event:e1',
                date: '2026-12-02',
                event: {
                  id: 'e1',
                  projectId: 'p1',
                  eventType: 'decision',
                  occurredAt: '2026-12-02',
                  title: 'Validation COPIL',
                  content: 'Go validé',
                  actors: ['DSI'],
                  sourceRef: '',
                  topicIds: [],
                  createdAt: '2026-12-02T00:00:00Z',
                  updatedAt: '2026-12-02T00:00:00Z',
                },
              },
            ],
          }
        }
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
                title: 'Tester la reprise',
                description: '',
                columnStatus: 'todo',
                priority: 'high',
                importance: 3,
                dueDate: '2026-12-05',
                dueTime: null,
                waitingOn: '',
                position: 0,
                completedAt: null,
                topicIds: [],
                checklist: [],
                createdAt: '2026-12-01T00:00:00Z',
                updatedAt: '2026-12-01T00:00:00Z',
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
                name: 'Infra',
                description: '',
                color: '#2de2e6',
                archived: false,
                projectCount: 1,
                taskCount: 0,
                noteCount: 0,
                eventCount: 0,
                createdAt: '2026-12-01T00:00:00Z',
                updatedAt: '2026-12-01T00:00:00Z',
              },
            ],
          }
        }
        if (prop === 'projectDocProposalGet') return { ok: true, value: null }
        return { ok: true, value: [] }
      },
    },
  ) as never
}

describe('ProjectsPage & ProjectDetailPage', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('liste les projets et ouvre la boîte de création', async () => {
    const { api } = createFakeTaskApi({ workspace: makeWorkspaceProxy() })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithRouter(<ProjectsPage />)

    await waitFor(() => {
      expect(screen.getByText('Migration ERP')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /nouveau projet/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('affiche le détail d’un projet, sa frise et les dialogues d’édition / fait', async () => {
    const { api } = createFakeTaskApi({ workspace: makeWorkspaceProxy() })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithRouter(
      <Route path="/projects/:id">{() => <ProjectDetailPage />}</Route>,
      '/projects/p1',
    )

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Migration ERP' })).toBeInTheDocument()
      expect(screen.getByText('Validation COPIL')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /consigner un fait/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
