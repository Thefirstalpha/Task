import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Route, Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { createFakeTaskApi } from '../../test/fake-api'
import ProjectDetailPage from './ProjectDetailPage'

function renderProjectDetail(path = '/projects/p1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { hook } = memoryLocation({ path, static: true })
  return render(
    <QueryClientProvider client={client}>
      <Router hook={hook}>
        <Route path="/projects/:id">{() => <ProjectDetailPage />}</Route>
      </Router>
    </QueryClientProvider>,
  )
}

describe('ProjectDetailPage tabs & actions', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('bascule entre les onglets Frise, Tâches, Notes et Documentation', async () => {
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => async () => {
            await Promise.resolve()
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
                  topicIds: [],
                  openTaskCount: 1,
                  createdAt: '2026-12-01T00:00:00Z',
                  updatedAt: '2026-12-01T00:00:00Z',
                },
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
            if (prop === 'notesList') {
              return {
                ok: true,
                value: [
                  {
                    id: 'n1',
                    projectId: 'p1',
                    title: 'Note architecture ERP',
                    bodyMarkdown: 'Détails',
                    meetingDate: '2026-12-01',
                    participants: [],
                    pinned: false,
                    archived: false,
                    topicIds: [],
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
      ) as never,
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderProjectDetail()

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Migration ERP' })).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('radio', { name: /^tâches \(/i }))
    await waitFor(() => {
      expect(screen.getByText('Tester la reprise')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('radio', { name: /^notes \(/i }))
    await waitFor(() => {
      expect(screen.getByText('Note architecture ERP')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('radio', { name: /^documentation/i }))
    await waitFor(() => {
      expect(screen.getByText(/base de connaissances/i)).toBeInTheDocument()
    })
  })
})
