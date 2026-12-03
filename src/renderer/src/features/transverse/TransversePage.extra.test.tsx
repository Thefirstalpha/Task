import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import TransversePage from './TransversePage'

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('TransversePage actions', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('crée une tâche autonome et un nouvel axe transverse', async () => {
    const taskCreate = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true, value: { id: 't-new' } }
    })
    const topicCreate = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true, value: { id: 'top-new' } }
    })

    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => {
            if (prop === 'taskCreate') return taskCreate
            if (prop === 'topicCreate') return topicCreate
            return async () => (await Promise.resolve(), { ok: true, value: [] })
          },
        },
      ) as never,
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithProviders(<TransversePage />)

    const input = screen.getByPlaceholderText(/Répondre au mail de Yannick/i)
    fireEvent.change(input, { target: { value: 'Relancer DSI' } })
    fireEvent.click(screen.getByRole('button', { name: /ajouter/i }))

    await waitFor(() => {
      expect(taskCreate).toHaveBeenCalled()
    })

    fireEvent.click(screen.getByRole('button', { name: /nouvel axe/i }))
    const nameInput = screen.getByPlaceholderText(/ex\. sécurité/i)
    fireEvent.change(nameInput, { target: { value: 'Performance' } })
    fireEvent.submit(nameInput.closest('form')!)

    await waitFor(() => {
      expect(topicCreate).toHaveBeenCalled()
    })
  })
})
