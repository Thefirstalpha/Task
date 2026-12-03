import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import TransversePage from './TransversePage'

const NOW = '2026-12-03T10:00:00.000Z'

describe('TransversePage cross-view & topic actions', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche la vue croisée complète d’un axe et supprime un axe', async () => {
    const workspaceCall = vi.fn(async (prop: string, _input?: unknown) => {
      await Promise.resolve()
      if (prop === 'tasksList') {
        return {
          ok: true as const,
          value: [
            {
              id: 't-solo',
              title: 'Répondre à Yannick',
              descriptionMarkdown: '',
              projectId: null,
              topicId: 'top1',
              topicIds: ['top1'],
              columnStatus: 'todo',
              priority: 'high',
              dueDate: null,
              dueTime: null,
              waitingOn: null,
              sourceEventId: null,
              sourceNoteId: null,
              sortOrder: 0,
              createdAt: NOW,
              updatedAt: NOW,
              completedAt: null,
              projectName: null,
              projectColor: null,
              topicName: 'Sécurité',
              tags: [],
              checklist: [],
            },
          ],
        }
      }
      if (prop === 'topicsList') {
        return {
          ok: true as const,
          value: [
            {
              id: 'top1',
              name: 'Sécurité',
              color: '#ff3d8b',
              description: '',
              createdAt: NOW,
              updatedAt: NOW,
              archivedAt: null,
              projectCount: 1,
              noteCount: 1,
              eventCount: 1,
              taskCount: 1,
            },
          ],
        }
      }
      if (prop === 'topicCrossView') {
        return {
          ok: true as const,
          value: {
            topic: {
              id: 'top1',
              name: 'Sécurité',
              color: '#ff3d8b',
              description: '',
              createdAt: NOW,
              updatedAt: NOW,
              archivedAt: null,
              projectCount: 1,
              noteCount: 1,
              eventCount: 1,
              taskCount: 1,
            },
            projects: [
              {
                id: 'p1',
                name: 'Alpha',
                description: '',
                status: 'active',
                color: '#ff3d8b',
                sortOrder: 0,
                createdAt: NOW,
                updatedAt: NOW,
                archivedAt: null,
              },
            ],
            events: [
              {
                id: 'e1',
                projectId: 'p1',
                eventType: 'decision',
                title: 'Validation ISO',
                contentMarkdown: 'OK',
                occurredAt: '2026-12-03',
                actorsJson: '[]',
                sourceRef: null,
                createdAt: NOW,
                updatedAt: NOW,
              },
            ],
            notes: [
              {
                id: 'n1',
                projectId: 'p1',
                title: 'Note Audit',
                bodyMarkdown: 'RAS',
                meetingDate: '2026-12-03',
                participantsJson: '[]',
                createdAt: NOW,
                updatedAt: NOW,
              },
            ],
            tasks: [
              {
                id: 't1',
                title: 'Corriger faille',
                descriptionMarkdown: '',
                projectId: 'p1',
                topicId: 'top1',
                columnStatus: 'todo',
                priority: 'high',
                dueDate: null,
                dueTime: null,
                waitingOn: null,
                sourceEventId: null,
                sourceNoteId: null,
                sortOrder: 0,
                createdAt: NOW,
                updatedAt: NOW,
                completedAt: null,
              },
            ],
          },
        }
      }
      return { ok: true as const, value: [] }
    })

    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_t, prop) => (input: unknown) => workspaceCall(String(prop), input),
        },
      ) as never,
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <Router>
          <TransversePage />
        </Router>
      </QueryClientProvider>,
    )

    const topicButtons = await screen.findAllByRole('button', { name: /Sécurité/i })
    fireEvent.click(topicButtons[1]!)

    expect(await screen.findByText(/Vue transversale : Sécurité/i)).toBeInTheDocument()
    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(screen.getByText('Validation ISO')).toBeInTheDocument()
    expect(screen.getByText('Note Audit')).toBeInTheDocument()
    expect(screen.getByText('Corriger faille')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Supprimer l'axe Sécurité/i }))
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith('topicDelete', { id: 'top1' })
    })

    // Tâche autonome : terminer puis supprimer
    fireEvent.click(screen.getByRole('button', { name: /Terminer la tâche/i }))
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith('taskUpdate', {
        id: 't-solo',
        columnStatus: 'done',
      })
    })
    fireEvent.click(screen.getByRole('button', { name: /Supprimer la tâche/i }))
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith('taskDelete', { id: 't-solo' })
    })
  })
})
