import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import InboxPage from './InboxPage'

const NOW = '2026-12-03T10:00:00.000Z'

const SOURCE = {
  id: 's1',
  kind: 'email',
  title: 'Mail multi-sujets',
  senderOrAuthor: 'alice@corp.test',
  participants: [],
  occurredAt: '2026-12-03',
  status: 'pending',
  rawText: 'Sujet A et Sujet B',
  attachments: [],
  createdAt: NOW,
  updatedAt: NOW,
}

const PROJECTS = [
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
]

describe('InboxPage manual split & dispatch', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('découpe manuellement une source, ajoute une tâche et valide le classement', async () => {
    const workspaceCall = vi.fn(async (prop: string, _input?: unknown) => {
      await Promise.resolve()
      if (prop === 'sourcesList') return { ok: true as const, value: [SOURCE] }
      if (prop === 'projectsList') return { ok: true as const, value: PROJECTS }
      if (prop === 'topicsList') return { ok: true as const, value: [] }
      if (prop === 'sourceAnalysisGet') return { ok: true as const, value: null }
      if (prop === 'sourceCommitManual') {
        return {
          ok: true as const,
          value: { eventIds: [], noteIds: [], taskIds: ['t1'] },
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
          <InboxPage />
        </Router>
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(screen.getAllByText('Mail multi-sujets').length).toBeGreaterThan(0)
    })

    // Ajoute un 2e sujet puis une tâche
    fireEvent.click(screen.getByRole('button', { name: /découper \(\+1 sujet\)/i }))
    expect(screen.getByText(/sujet 2 sur 2/i)).toBeInTheDocument()

    const addTaskButtons = screen.getAllByRole('button', { name: /ajouter une tâche/i })
    fireEvent.click(addTaskButtons[0]!)
    const actionInput = screen.getByPlaceholderText(/action 1/i)
    fireEvent.change(actionInput, { target: { value: 'Envoyer compte-rendu' } })

    // Sélectionne le projet Alpha sur les 2 sujets
    const selects = screen.getAllByRole('combobox')
    for (const sel of selects) {
      if ((sel as HTMLSelectElement).querySelector('option[value="p1"]')) {
        fireEvent.change(sel, { target: { value: 'p1' } })
      }
    }

    const submitBtn = screen.getByRole('button', { name: /valider le classement/i })
    await waitFor(() => {
      expect(submitBtn).toBeEnabled()
    })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith(
        'sourceCommitManual',
        expect.objectContaining({ sourceId: 's1' }),
      )
    })
  })
})
