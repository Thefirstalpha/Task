import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import type { SourceItemSummary } from '@shared/workspace/model'
import { createFakeTaskApi } from '../../test/fake-api'
import { AiAnalysisPanel } from './AiReviewCard'

const source: SourceItemSummary = {
  id: '019abcde-0000-7000-8000-000000000020',
  kind: 'document',
  title: 'Backlog DDI',
  senderOrAuthor: '',
  participants: [],
  occurredAt: '2026-12-02',
  rawText: 'Backlog',
  contentHash: 'a'.repeat(64),
  externalRef: '',
  status: 'processed',
  attachments: [],
  createdAt: '2026-12-02T10:00:00Z',
  updatedAt: '2026-12-02T10:00:00Z',
}

function setup(analyzeSource: () => Promise<{ ok: true; splitCount: number }>) {
  const base = createFakeTaskApi().api
  const { api } = createFakeTaskApi({
    ai: {
      ...base.ai,
      getConfig: async () => ({ ...(await base.ai.getConfig()), enabled: true, ready: true }),
      analyzeSource,
      extractSource: async () => Promise.resolve({ ok: true, itemCount: 0 }),
      planSourceImpact: async () =>
        Promise.resolve({ ok: false as const, reason: 'disabled' as const }),
    },
    workspace: new Proxy(
      {},
      {
        get: (_target, prop) => async () => {
          await Promise.resolve()
          if (prop === 'sourceEventsList') {
            return {
              ok: true,
              value: [
                {
                  id: 'e1',
                  projectId: 'p1',
                  projectName: 'DDI',
                  eventType: 'update',
                  occurredAt: '2026-12-02',
                  title: 'Backlog des fonctionnalités DDI',
                  content: '',
                },
              ],
            }
          }
          if (prop === 'sourceAnalysisGet') return { ok: true, value: null }
          return { ok: true, value: [] }
        },
      },
    ) as never,
  })
  Object.defineProperty(window, 'task', { value: api, configurable: true })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <Router>
        <AiAnalysisPanel source={source} projects={[]} topics={[]} onCommitted={() => undefined} />
      </Router>
    </QueryClientProvider>,
  )
}

describe('réanalyse d’une source déjà classée', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('signale ce qui est déjà issu de la source et relance l’analyse', async () => {
    const analyzeSource = vi.fn(async () => Promise.resolve({ ok: true as const, splitCount: 1 }))
    setup(analyzeSource)

    await waitFor(() => {
      expect(screen.getByText(/Backlog des fonctionnalités DDI/)).toBeInTheDocument()
    })
    expect(screen.getByText(/Source déjà classée/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'DDI' })).toHaveAttribute('href', '/projects/p1')

    fireEvent.click(screen.getByRole('button', { name: /Relancer l’analyse/ }))
    await waitFor(() => {
      expect(analyzeSource).toHaveBeenCalledWith({ sourceId: source.id })
    })
  })
})
