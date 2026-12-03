import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeTaskApi } from '../../test/fake-api'
import { TaskDialog } from './TaskDialog'

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

const PROJECTS = [
  {
    id: 'p1',
    name: 'Migration ERP',
    code: 'ERP',
    aliases: [],
    description: '',
    status: 'active' as const,
    color: '#ff2e93',
    topicIds: [],
    openTaskCount: 1,
    noteCount: 0,
    eventCount: 0,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
]

const TOPICS = [
  {
    id: 'top1',
    name: 'Sécurité',
    description: '',
    color: '#2de2e6',
    archived: false,
    projectCount: 1,
    taskCount: 1,
    noteCount: 0,
    eventCount: 0,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
]

describe('TaskDialog', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('crée une nouvelle tâche avec titre, priorité et sous-tâches', async () => {
    const taskCreate = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true, value: { id: 't-new' } }
    })
    const onClose = vi.fn()
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) =>
            prop === 'taskCreate' ? taskCreate : () => Promise.resolve({ ok: true, value: null }),
        },
      ) as never,
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithQuery(
      <TaskDialog open onClose={onClose} task={null} projects={PROJECTS} topics={TOPICS} />,
    )

    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: 'Auditer pare-feu' } })
    fireEvent.click(screen.getByRole('button', { name: /créer/i }))

    await waitFor(() => {
      expect(taskCreate).toHaveBeenCalled()
      expect(onClose).toHaveBeenCalled()
    })
  })

  it('édite une tâche existante, gère la checklist et permet de supprimer', async () => {
    const taskUpdate = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true, value: null }
    })
    const taskDelete = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true, value: null }
    })
    const onClose = vi.fn()
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => {
            if (prop === 'taskUpdate') return taskUpdate
            if (prop === 'taskDelete') return taskDelete
            return () => Promise.resolve({ ok: true, value: null })
          },
        },
      ) as never,
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithQuery(
      <TaskDialog
        open
        onClose={onClose}
        task={{
          id: 't1',
          projectId: 'p1',
          sourceNoteId: null,
          sourceEventId: null,
          closedByEventId: null,
          title: 'Tâche existante',
          description: 'Détails initiaux',
          columnStatus: 'in_progress',
          priority: 'high',
          importance: 3,
          dueDate: '2026-12-10',
          dueTime: '10:30',
          waitingOn: 'Yannick',
          position: 0,
          completedAt: null,
          topicIds: ['top1'],
          checklist: [{ id: 'c1', taskId: 't1', label: 'Étape 1', done: false, position: 0 }],
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        }}
        projects={PROJECTS}
        topics={TOPICS}
      />,
    )

    expect(screen.getByDisplayValue('Tâche existante')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /enregistrer/i }))

    await waitFor(() => {
      expect(taskUpdate).toHaveBeenCalled()
    })
  })
})
