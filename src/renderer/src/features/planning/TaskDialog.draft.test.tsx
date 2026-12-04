import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeTaskApi } from '../../test/fake-api'
import { TaskDialog } from './TaskDialog'

function installApi(
  taskCreate = vi.fn(() => Promise.resolve({ ok: true, value: { id: 't-new' } })),
) {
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
  return taskCreate
}

function renderTaskDialog(open: boolean, onClose: () => void, client: QueryClient) {
  return (
    <QueryClientProvider client={client}>
      <TaskDialog open={open} onClose={onClose} task={null} projects={[]} topics={[]} />
    </QueryClientProvider>
  )
}

const titleField = () => screen.getAllByRole('textbox')[0] as HTMLInputElement

describe('TaskDialog — brouillon', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('conserve la saisie après une fermeture sans validation, l’efface après validation', async () => {
    const taskCreate = installApi()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const onClose = vi.fn()
    const { rerender } = render(renderTaskDialog(true, onClose, client))

    fireEvent.change(titleField(), { target: { value: 'Relancer Paul' } })
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalled()

    rerender(renderTaskDialog(false, onClose, client))
    rerender(renderTaskDialog(true, onClose, client))
    expect(titleField().value).toBe('Relancer Paul')

    fireEvent.click(screen.getByRole('button', { name: /créer/i }))
    await waitFor(() => expect(taskCreate).toHaveBeenCalled())

    rerender(renderTaskDialog(false, onClose, client))
    rerender(renderTaskDialog(true, onClose, client))
    expect(titleField().value).toBe('')
  })

  it('« Annuler » abandonne le brouillon', () => {
    installApi()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const onClose = vi.fn()
    const { rerender } = render(renderTaskDialog(true, onClose, client))

    fireEvent.change(titleField(), { target: { value: 'À jeter' } })
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))

    rerender(renderTaskDialog(false, onClose, client))
    rerender(renderTaskDialog(true, onClose, client))
    expect(titleField().value).toBe('')
  })
})
