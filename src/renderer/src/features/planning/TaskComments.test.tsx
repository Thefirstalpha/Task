import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TaskComment } from '@shared/workspace/model'
import { createFakeTaskApi } from '../../test/fake-api'
import { TaskComments } from './TaskComments'

const COMMENTS: TaskComment[] = [
  {
    id: 'k2',
    taskId: 't1',
    kind: 'closing',
    body: 'Devis reçu\nÀ valider',
    createdAt: '2026-12-10T09:30:00.000Z',
  },
  {
    id: 'k1',
    taskId: 't1',
    kind: 'note',
    body: 'Devis demandé',
    createdAt: '2026-12-03T08:00:00.000Z',
  },
]

function setup(onParentSubmit = vi.fn()) {
  const workspaceCall = vi.fn((prop: string, _input?: unknown) =>
    Promise.resolve(
      prop === 'taskCommentsList'
        ? { ok: true as const, value: COMMENTS }
        : { ok: true as const, value: prop === 'taskCommentAdd' ? { id: 'k3' } : null },
    ),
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
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onParentSubmit()
        }}
      >
        <TaskComments taskId="t1" />
      </form>
    </QueryClientProvider>,
  )
  return { workspaceCall, onParentSubmit }
}

describe('TaskComments', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche les commentaires datés, du plus récent au plus ancien', async () => {
    setup()
    expect(await screen.findByText('Suivi (2)')).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Devis reçu')
    expect(items[1]).toHaveTextContent('Devis demandé')
    expect(items[0]).toHaveTextContent('Fermeture')
    expect(items[1]).not.toHaveTextContent('Fermeture')
    expect(items[0]?.querySelector('time')).toHaveAttribute('datetime', '2026-12-10T09:30:00.000Z')
  })

  it('publie un commentaire sans soumettre le formulaire de la tâche, puis le supprime', async () => {
    const { workspaceCall, onParentSubmit } = setup()
    await screen.findByText('Suivi (2)')
    const field = screen.getByLabelText('Nouveau commentaire')

    fireEvent.change(field, { target: { value: '  Relance envoyée  ' } })
    fireEvent.click(screen.getByRole('button', { name: /Commenter/ }))
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith('taskCommentAdd', {
        taskId: 't1',
        body: 'Relance envoyée',
      })
    })
    await waitFor(() => expect(field).toHaveValue(''))

    fireEvent.change(field, { target: { value: 'Via raccourci' } })
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true })
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith('taskCommentAdd', {
        taskId: 't1',
        body: 'Via raccourci',
      })
    })

    fireEvent.click(screen.getAllByRole('button', { name: /Supprimer le commentaire/ })[1]!)
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith('taskCommentDelete', { id: 'k1' })
    })
    expect(onParentSubmit).not.toHaveBeenCalled()
  })
})
