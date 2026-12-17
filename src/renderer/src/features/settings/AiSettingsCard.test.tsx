import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { createFakeTaskApi } from '../../test/fake-api'
import { useSettingsStore } from '../../stores/settings'
import { AiSettingsCard } from './AiSettingsCard'

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

describe('AiSettingsCard', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS } })
    vi.restoreAllMocks()
  })

  it('affiche la configuration IA et permet de tester la connexion', async () => {
    const testConnection = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true as const }
    })
    const { api } = createFakeTaskApi({
      ai: {
        getConfig: async () =>
          Promise.resolve({
            enabled: true,
            provider: 'anthropic',
            baseUrl: 'https://api.anthropic.com',
            model: 'claude-sonnet-4-5',
            authMode: 'token',
            tokenConfigured: true,
            helperCommand: '',
            helperSource: 'claude-settings',
            ready: true,
            secureStorageAvailable: true,
          }),
        updateConfig: async () => Promise.resolve({ ok: true, config: {} as never }),
        detectClaudeHelper: async () => Promise.resolve({ found: false, command: '', baseUrl: '' }),
        testConnection,
        analyzeSource: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        extractSource: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        planSourceImpact: async () =>
          Promise.resolve({ ok: false as const, reason: 'disabled' as const }),
        planChatAction: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        generateBriefing: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        proposeProjectDocs: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        reformatNote: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
      },
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithQuery(<AiSettingsCard />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /tester la connexion/i })).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /tester la connexion/i }))
    await waitFor(() => {
      expect(testConnection).toHaveBeenCalled()
    })
  })

  it('indique si les images sont transmises selon le réglage « Analyse des images »', async () => {
    const { api } = createFakeTaskApi()
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    const { unmount } = renderWithQuery(<AiSettingsCard />)
    expect(await screen.findByText(/Les images ne sont pas envoyées/)).toBeInTheDocument()
    unmount()

    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, aiImageAnalysis: true } })
    renderWithQuery(<AiSettingsCard />)
    expect(await screen.findByText(/Les images jointes sont aussi envoyées/)).toBeInTheDocument()
    expect(screen.queryByText(/Les images ne sont pas envoyées/)).not.toBeInTheDocument()
  })
})
