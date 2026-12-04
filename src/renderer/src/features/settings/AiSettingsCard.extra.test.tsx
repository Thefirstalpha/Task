import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeTaskApi } from '../../test/fake-api'
import { AiSettingsCard } from './AiSettingsCard'

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

describe('AiSettingsCard provider & helper', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('bascule le fournisseur, détecte le helper Claude et enregistre', async () => {
    const updateConfig = vi.fn(async () => {
      await Promise.resolve()
      return {
        ok: true as const,
        config: {
          enabled: true,
          provider: 'google' as const,
          baseUrl: 'https://generativelanguage.googleapis.com',
          model: 'gemini-2.5-flash',
          authMode: 'token' as const,
          tokenConfigured: true,
          helperCommand: '',
          helperSource: 'claude-settings' as const,
          ready: true,
          secureStorageAvailable: true,
        },
      }
    })
    const detectClaudeHelper = vi.fn(async () => {
      await Promise.resolve()
      return { found: true, command: 'echo sk-ant-helper', baseUrl: 'https://api.anthropic.com' }
    })

    const { api } = createFakeTaskApi({
      ai: {
        getConfig: async () =>
          Promise.resolve({
            enabled: true,
            provider: 'anthropic',
            baseUrl: 'https://api.anthropic.com',
            model: 'claude-sonnet-4-5',
            authMode: 'helper',
            tokenConfigured: false,
            helperCommand: '',
            helperSource: 'claude-settings',
            ready: false,
            secureStorageAvailable: true,
          }),
        updateConfig,
        detectClaudeHelper,
        testConnection: async () => Promise.resolve({ ok: true }),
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
      expect(screen.getByRole('button', { name: /importer depuis/i })).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /importer depuis/i }))
    await waitFor(() => {
      expect(detectClaudeHelper).toHaveBeenCalled()
    })

    fireEvent.click(screen.getByRole('button', { name: /^enregistrer$/i }))
    await waitFor(() => {
      expect(updateConfig).toHaveBeenCalled()
    })
  })
})
