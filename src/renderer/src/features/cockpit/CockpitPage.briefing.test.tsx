import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import CockpitPage from './CockpitPage'

describe('CockpitPage briefings', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('génère le briefing du jour et consulte un briefing archivé', async () => {
    await Promise.resolve()
    const generateBriefing = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        briefing: {
          id: 'b-today',
          briefingDate: '2026-12-03',
          summaryMarkdown: '## Priorités du jour\n- Finaliser audit',
          generatedAt: '2026-12-03T08:00:00Z',
          model: 'claude-sonnet-4-5',
          highlightedTaskIds: [],
        },
      }),
    )

    const base = createFakeTaskApi().api
    const workspaceCall = vi.fn(async (prop: string, input: unknown) => {
      if (prop === 'briefingsList') {
        return {
          ok: true as const,
          value: [
            {
              id: 'b-old',
              briefingDate: '2026-12-01',
              summaryMarkdown: 'Ancien briefing archivé',
              generatedAt: '2026-12-01T08:00:00Z',
              model: 'claude-sonnet-4-5',
            },
          ],
        }
      }
      if (prop === 'briefingGet') {
        return {
          ok: true as const,
          value: {
            id: 'b-old',
            briefingDate: '2026-12-01',
            summaryMarkdown: 'Ancien briefing archivé',
            generatedAt: '2026-12-01T08:00:00Z',
            model: 'claude-sonnet-4-5',
          },
        }
      }
      const fn = (base.workspace as unknown as Record<string, (i: unknown) => Promise<unknown>>)[
        prop
      ]
      return fn ? fn(input) : { ok: true as const, value: [] }
    })

    const { api } = createFakeTaskApi({
      ai: {
        ...base.ai,
        getConfig: () =>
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
        generateBriefing,
      },
      workspace: new Proxy(
        {},
        {
          get: (_t, prop) => (input: unknown) => workspaceCall(String(prop), input),
        },
      ) as never,
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <Router>
          <CockpitPage />
        </Router>
      </QueryClientProvider>,
    )

    const select = await screen.findByRole('combobox', { name: /choisir un briefing/i })
    fireEvent.change(select, { target: { value: '2026-12-01' } })

    expect(await screen.findByText(/Briefing archivé du 2026-12-01/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /revenir au briefing du jour/i }))

    const genBtn = await screen.findByRole('button', {
      name: /générer le briefing|actualiser le briefing/i,
    })
    fireEvent.click(genBtn)
    await waitFor(() => {
      expect(generateBriefing).toHaveBeenCalled()
    })
  })
})
