import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeTaskApi } from '../../test/fake-api'
import { ProjectEventDialog } from './ProjectEventDialog'
import { ProjectFormDialog } from './ProjectFormDialog'

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

const TOPICS = [
  {
    id: 'top1',
    name: 'Sécurité',
    description: '',
    color: '#2de2e6',
    archived: false,
    projectCount: 0,
    taskCount: 0,
    noteCount: 0,
    eventCount: 0,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
]

describe('ProjectFormDialog & ProjectEventDialog', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('crée un projet via ProjectFormDialog', async () => {
    const projectCreate = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true, value: { id: 'p-new' } }
    })
    const onClose = vi.fn()
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) =>
            prop === 'projectCreate'
              ? projectCreate
              : () => Promise.resolve({ ok: true, value: null }),
        },
      ) as never,
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithQuery(<ProjectFormDialog open onClose={onClose} project={null} topics={TOPICS} />)

    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: 'Nouveau Projet' } })
    fireEvent.click(screen.getByRole('button', { name: /créer le projet/i }))

    await waitFor(() => {
      expect(projectCreate).toHaveBeenCalled()
      expect(onClose).toHaveBeenCalled()
    })
  })

  it('consigne un fait et reformate avec l’IA (kind: fact) via ProjectEventDialog', async () => {
    const projectEventCreate = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true, value: { id: 'ev-new' } }
    })
    const reformatNote = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true as const, markdown: 'Fait reformulé par IA' }
    })
    const onClose = vi.fn()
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
        planChatAction: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        generateBriefing: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        proposeProjectDocs: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
        reformatNote,
      },
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) =>
            prop === 'projectEventCreate'
              ? projectEventCreate
              : () => Promise.resolve({ ok: true, value: null }),
        },
      ) as never,
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithQuery(
      <ProjectEventDialog open onClose={onClose} projectId="p1" event={null} topics={TOPICS} />,
    )

    const inputs = screen.getAllByRole('textbox')
    fireEvent.change(inputs[0]!, { target: { value: 'Décision COPIL' } })
    // Le contenu se saisit avec l'éditeur Riche ↔ Markdown des notes (D04).
    fireEvent.click(screen.getByRole('radio', { name: 'Markdown' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Contenu Markdown' }), {
      target: { value: '- Go validé en séance.' },
    })

    const reformatBtn = screen.getByRole('button', { name: /reformater avec l’ia/i })
    await waitFor(() => {
      expect(reformatBtn).toBeEnabled()
    })
    fireEvent.click(reformatBtn)
    await waitFor(() => {
      expect(reformatNote).toHaveBeenCalledWith(expect.objectContaining({ kind: 'fact' }))
    })

    fireEvent.click(screen.getByRole('button', { name: /ajouter à l’historique/i }))
    await waitFor(() => {
      expect(projectEventCreate).toHaveBeenCalled()
    })
  })
})
