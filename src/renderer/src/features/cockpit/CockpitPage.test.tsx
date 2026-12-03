import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { todayIsoDate } from '@shared/dates'
import { createFakeTaskApi } from '../../test/fake-api'
import CockpitPage from './CockpitPage'

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('CockpitPage', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche la vue d’ensemble, les tâches prioritaires et le briefing avec historique', async () => {
    const today = todayIsoDate()
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => async (input?: { date?: string }) => {
            await Promise.resolve()
            if (prop === 'workspaceOverview') {
              return {
                ok: true,
                value: {
                  activeProjectCount: 2,
                  openTaskCount: 3,
                  overdueTaskCount: 1,
                  pendingInboxCount: 1,
                  priorityTasks: [
                    {
                      id: 't1',
                      projectId: 'p1',
                      sourceNoteId: null,
                      sourceEventId: null,
                      closedByEventId: null,
                      title: 'Boucler le budget',
                      description: '',
                      columnStatus: 'todo',
                      priority: 'urgent',
                      importance: 3,
                      dueDate: today,
                      dueTime: '14:00',
                      waitingOn: '',
                      position: 0,
                      completedAt: null,
                      topicIds: [],
                      checklist: [],
                      createdAt: '2026-12-01T10:00:00Z',
                      updatedAt: '2026-12-01T10:00:00Z',
                    },
                  ],
                  recentProjects: [
                    {
                      id: 'p1',
                      name: 'Projet Alpha',
                      code: 'ALP',
                      aliases: [],
                      description: '',
                      status: 'active',
                      color: '#ff2e93',
                      topicIds: [],
                      openTaskCount: 1,
                      createdAt: '2026-12-01T10:00:00Z',
                      updatedAt: '2026-12-01T10:00:00Z',
                    },
                  ],
                  recentNotes: [
                    {
                      id: 'n1',
                      projectId: 'p1',
                      title: 'CR COPIL',
                      bodyMarkdown: 'Points',
                      meetingDate: today,
                      participants: [],
                      pinned: true,
                      archived: false,
                      topicIds: [],
                      createdAt: '2026-12-01T10:00:00Z',
                      updatedAt: '2026-12-01T10:00:00Z',
                    },
                  ],
                },
              }
            }
            if (prop === 'briefingsList') {
              return {
                ok: true,
                value: [
                  {
                    briefingDate: today,
                    model: 'claude-sonnet-4-5',
                    createdAt: '2026-12-03T08:00:00Z',
                  },
                  {
                    briefingDate: '2026-12-01',
                    model: 'claude-sonnet-4-5',
                    createdAt: '2026-12-01T08:00:00Z',
                  },
                ],
              }
            }
            if (prop === 'briefingGet') {
              const date = input?.date ?? today
              return {
                ok: true,
                value: {
                  briefingDate: date,
                  summaryMarkdown:
                    date === '2026-12-01' ? 'Briefing archivé hier' : 'Briefing du jour',
                  highlightedTaskIds: [],
                  model: 'claude-sonnet-4-5',
                  createdAt: `${date}T08:00:00Z`,
                },
              }
            }
            return { ok: true, value: [] }
          },
        },
      ) as never,
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithProviders(<CockpitPage />)

    await waitFor(() => {
      expect(screen.getByText('Boucler le budget')).toBeInTheDocument()
      expect(screen.getByText('Projet Alpha')).toBeInTheDocument()
      expect(screen.getByText('Briefing du jour')).toBeInTheDocument()
    })

    const select = screen.getByLabelText('Choisir un briefing')
    fireEvent.change(select, { target: { value: '2026-12-01' } })

    await waitFor(() => {
      expect(screen.getByText('Briefing archivé hier')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /revenir au briefing du jour/i }),
      ).toBeInTheDocument()
    })
  })
})
