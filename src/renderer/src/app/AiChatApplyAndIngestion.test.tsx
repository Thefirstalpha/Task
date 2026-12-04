import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../test/fake-api'
import AiChatBubble from './AiChatBubble'
import GlobalIngestionLayer from './GlobalIngestionLayer'

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('AiChatBubble operations & GlobalIngestionLayer', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('prévisualise et applique un plan d’actions dans AiChatBubble et monte GlobalIngestionLayer', async () => {
    const aiChatApply = vi.fn(async () => {
      await Promise.resolve()
      return {
        ok: true,
        value: {
          eventIds: [],
          noteIds: [],
          createdTaskIds: ['t-new'],
          completedTaskIds: [],
          createdDocPageIds: [],
          updatedDocPageIds: [],
          updatedTaskIds: [],
          createdReminderIds: [],
          deletedReminderIds: [],
          propertyIds: [],
        },
      }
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
        updateConfig: async () => Promise.resolve({ ok: false, reason: 'invalid-url' }),
        detectClaudeHelper: async () => Promise.resolve({ found: false, command: '', baseUrl: '' }),
        testConnection: async () => Promise.resolve({ ok: true }),
        analyzeSource: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        extractSource: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        planSourceImpact: async () =>
          Promise.resolve({ ok: false as const, reason: 'disabled' as const }),
        planChatAction: async () =>
          Promise.resolve({
            ok: true,
            plan: {
              reply: 'Je crée la tâche.',
              summary: 'Création tâche',
              model: 'claude-sonnet-4-5',
              generatedAt: '2026-12-03T10:00:00Z',
              operations: [
                {
                  kind: 'create_task',
                  projectId: null,
                  title: 'Nouvelle tâche IA',
                  description: '',
                  priority: 'high',
                  dueDate: null,
                },
              ],
            },
          }),
        generateBriefing: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        proposeProjectDocs: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        reformatNote: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
      },
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) =>
            prop === 'aiChatApply' ? aiChatApply : () => Promise.resolve({ ok: true, value: [] }),
        },
      ) as never,
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithProviders(
      <>
        <GlobalIngestionLayer />
        <AiChatBubble />
      </>,
    )

    fireEvent.click(screen.getByRole('button', { name: /ouvrir la bulle ia/i }))
    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument()
    })

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Crée une tâche' } })
    fireEvent.click(screen.getByRole('button', { name: /envoyer/i }))

    await waitFor(() => {
      expect(screen.getByText('Création tâche')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /appliquer/i })).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /appliquer/i }))
    await waitFor(() => {
      expect(aiChatApply).toHaveBeenCalled()
    })
  })
})
