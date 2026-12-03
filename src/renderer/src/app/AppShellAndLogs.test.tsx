import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../test/fake-api'
import { AppShell } from './AppShell'
import LogViewerDialog from './LogViewerDialog'

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('AppShell & LogViewerDialog', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('rend le shell applicatif et affiche les journaux dans LogViewerDialog', async () => {
    const clearLogs = vi.fn(async () => (await Promise.resolve(), undefined))
    const { api } = createFakeTaskApi({
      app: {
        ...createFakeTaskApi().api.app,
        getLogs: async () =>
          Promise.resolve([
            {
              id: 1,
              timestamp: '2026-12-03T00:00:00Z',
              level: 'info',
              message: 'Démarrage OK',
            },
          ]),
        clearLogs,
      },
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithProviders(
      <>
        <AppShell>
          <div>Contenu principal</div>
        </AppShell>
        <LogViewerDialog open onClose={() => undefined} />
      </>,
    )

    expect(screen.getByText('Contenu principal')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText(/Démarrage OK/)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /effacer/i }))
    await waitFor(() => {
      expect(clearLogs).toHaveBeenCalled()
    })
  })
})
