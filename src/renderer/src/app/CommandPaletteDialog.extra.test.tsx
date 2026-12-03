import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../test/fake-api'
import CommandPaletteDialog from './CommandPaletteDialog'

describe('CommandPaletteDialog search & quick create', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('recherche FTS5, navigue au clavier et crée une tâche rapide', async () => {
    const workspaceCall = vi.fn(async (prop: string, _input?: unknown) => {
      await Promise.resolve()
      if (prop === 'workspaceSearch') {
        return {
          ok: true as const,
          value: [
            {
              kind: 'project',
              id: 'p1',
              title: 'Projet Alpha',
              subtitle: 'Actif',
              projectId: 'p1',
            },
            { kind: 'note', id: 'n1', title: 'Note COPIL', subtitle: '', projectId: null },
            { kind: 'task', id: 't1', title: 'Relancer Paul', subtitle: '', projectId: 'p1' },
          ],
        }
      }
      if (prop === 'taskCreate') {
        return { ok: true as const, value: { id: 't-new' } }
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

    const onClose = vi.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <Router>
          <CommandPaletteDialog open onClose={onClose} />
        </Router>
      </QueryClientProvider>,
    )

    const input = screen.getByRole('searchbox', { name: /rechercher dans task/i })
    fireEvent.change(input, { target: { value: 'Alpha' } })

    expect(await screen.findByText('Projet Alpha')).toBeInTheDocument()
    expect(screen.getByText('Note COPIL')).toBeInTheDocument()

    // Entrée navigue vers le premier résultat
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onClose).toHaveBeenCalled()

    // Création rapide de tâche
    fireEvent.click(screen.getByRole('button', { name: /créer la tâche « Alpha »/i }))
    await waitFor(() => {
      expect(workspaceCall).toHaveBeenCalledWith(
        'taskCreate',
        expect.objectContaining({ projectId: null, title: 'Alpha' }),
      )
    })
  })
})
