import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import PlanningPage from './PlanningPage'

describe('PlanningPage', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche le Kanban par colonnes et bascule vers la liste globale', async () => {
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => async () => {
            await Promise.resolve()
            if (prop === 'tasksList') {
              return {
                ok: true,
                value: [
                  {
                    id: '019abcde-0000-7000-8000-000000000010',
                    projectId: null,
                    sourceNoteId: null,
                    sourceEventId: null,
                    closedByEventId: null,
                    title: 'Répondre à Yannick',
                    description: '',
                    columnStatus: 'todo',
                    priority: 'urgent',
                    importance: 3,
                    dueDate: '2026-12-01',
                    waitingOn: '',
                    position: 0,
                    completedAt: null,
                    topicIds: [],
                    checklist: [
                      {
                        id: '019abcde-0000-7000-8000-000000000011',
                        taskId: '019abcde-0000-7000-8000-000000000010',
                        label: 'Joindre chiffrage',
                        done: false,
                        position: 0,
                      },
                    ],
                    createdAt: '2026-11-25T10:00:00Z',
                    updatedAt: '2026-11-25T10:00:00Z',
                  },
                ],
              }
            }
            if (prop === 'projectsList' || prop === 'topicsList') {
              return { ok: true, value: [] }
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
          <PlanningPage />
        </Router>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Répondre à Yannick')).toBeInTheDocument()
    expect(screen.getByText('✓ 0/1')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Colonne À faire' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Liste globale' }))
    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(screen.getByText('Transverse autonome')).toBeInTheDocument()
  })
})
