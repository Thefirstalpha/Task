import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import type { ProjectSummary, TaskSummary } from '@shared/workspace/model'
import { createFakeTaskApi } from '../../test/fake-api'
import { TaskDialog } from './TaskDialog'

const NOW = '2026-12-03T10:00:00.000Z'

const PROJECTS: ProjectSummary[] = [
  {
    id: 'p1',
    name: 'Alpha',
    code: 'ALP',
    aliases: [],
    description: '',
    status: 'active',
    color: '#ff3d8b',
    topicIds: [],
    openTaskCount: 1,
    noteCount: 0,
    eventCount: 0,
    createdAt: NOW,
    updatedAt: NOW,
  },
]

const TASK: TaskSummary = {
  id: 't1',
  title: 'Préparer COPIL',
  description: 'Détails',
  projectId: 'p1',
  columnStatus: 'in_progress',
  priority: 'high',
  importance: 2,
  dueDate: '2026-12-10',
  dueTime: '14:00',
  waitingOn: '',
  sourceEventId: 'e1',
  sourceNoteId: 'n1',
  closedByEventId: null,
  position: 0,
  topicIds: [],
  createdAt: NOW,
  updatedAt: NOW,
  completedAt: null,
  checklist: [
    {
      id: 'c1',
      taskId: 't1',
      label: 'Étape 1',
      done: false,
      position: 0,
    },
  ],
}

describe('TaskDialog checklist & edit', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('gère les sous-tâches et enregistre les modifications', async () => {
    const workspaceCall = vi.fn((_prop: string, _input?: unknown) =>
      Promise.resolve({
        ok: true as const,
        value: undefined,
      }),
    )
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_t, prop) => (input: unknown) => workspaceCall(String(prop), input),
        },
      ) as never,
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    const onClose = vi.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <Router>
          <TaskDialog open task={TASK} projects={PROJECTS} topics={[]} onClose={onClose} />
        </Router>
      </QueryClientProvider>,
    )

    // Cocher sous-tâche
    fireEvent.click(screen.getByRole('button', { name: 'Cocher Étape 1' }))
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith('taskChecklistToggle', { id: 'c1', done: true })
    })

    // Ajouter sous-tâche via Entrée
    const input = screen.getByPlaceholderText(/ajouter une sous-tâche/i)
    fireEvent.change(input, { target: { value: 'Nouvelle étape' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith('taskChecklistAdd', {
        taskId: 't1',
        label: 'Nouvelle étape',
      })
    })

    // Supprimer sous-tâche
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer sous-tâche Étape 1' }))
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith('taskChecklistDelete', { id: 'c1' })
    })

    // Liens d'origine présents
    expect(screen.getByText(/voir la note d’origine/i)).toBeInTheDocument()
    expect(screen.getByText(/voir le projet d’origine/i)).toBeInTheDocument()

    // Enregistrer
    fireEvent.click(screen.getByRole('button', { name: /enregistrer/i }))
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith(
        'taskUpdate',
        expect.objectContaining({ id: 't1', title: 'Préparer COPIL' }),
      )
    })
  })

  it('propose un motif de fermeture optionnel quand la tâche passe à « Terminé »', async () => {
    const workspaceCall = vi.fn((_prop: string, _input?: unknown) =>
      Promise.resolve({ ok: true as const, value: undefined }),
    )
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        { get: (_t, prop) => (input: unknown) => workspaceCall(String(prop), input) },
      ) as never,
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <Router>
          <TaskDialog open task={TASK} projects={PROJECTS} topics={[]} onClose={vi.fn()} />
        </Router>
      </QueryClientProvider>,
    )

    expect(screen.queryByLabelText(/Motif de fermeture/)).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Statut'), { target: { value: 'done' } })
    fireEvent.change(screen.getByLabelText(/Motif de fermeture/), {
      target: { value: ' Remplacée par le lot réseau ' },
    })
    fireEvent.click(screen.getByRole('button', { name: /enregistrer/i }))
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith(
        'taskUpdate',
        expect.objectContaining({
          id: 't1',
          columnStatus: 'done',
          closingComment: 'Remplacée par le lot réseau',
        }),
      )
    })
  })
})
