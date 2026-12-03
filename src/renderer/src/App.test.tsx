import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { ErrorScreen } from './components/ErrorScreen'
import { useSettingsStore } from './stores/settings'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { createFakeTaskApi } from './test/fake-api'

describe('App root & ErrorScreen', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('rend App quand le coffre est prêt et affiche ErrorScreen', async () => {
    const { api } = createFakeTaskApi()
    Object.defineProperty(window, 'task', { value: api, configurable: true })
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS }, ready: true })

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText(/cockpit/i)).toBeInTheDocument()
    })

    render(<ErrorScreen scope="page" error={new Error('Détail erreur')} onRetry={vi.fn()} />)
    expect(screen.getByText(/Error: Détail erreur/i)).toBeInTheDocument()
  })
})
