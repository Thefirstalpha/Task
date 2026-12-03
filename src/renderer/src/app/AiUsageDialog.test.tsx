import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../test/fake-api'
import { AiUsageDialog } from './AiUsageDialog'
import { StatusBar } from './StatusBar'

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('AiUsageDialog & StatusBar', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche la consommation IA et permet de purger le journal', async () => {
    const purgeMock = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true, value: { deleted: 4 } }
    })
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => {
            if (prop === 'aiUsagePurge') return purgeMock
            return async () => {
              await Promise.resolve()
              if (prop === 'aiUsageSummary') {
                return {
                  ok: true,
                  value: {
                    today: {
                      calls: 2,
                      inputTokens: 1200,
                      outputTokens: 300,
                      cacheReadTokens: 0,
                      cacheWriteTokens: 0,
                      costUsd: 0.012,
                      unpricedCalls: 0,
                    },
                    month: {
                      calls: 10,
                      inputTokens: 10_000,
                      outputTokens: 2500,
                      cacheReadTokens: 0,
                      cacheWriteTokens: 0,
                      costUsd: 0.15,
                      unpricedCalls: 0,
                    },
                    allTime: {
                      calls: 10,
                      inputTokens: 10_000,
                      outputTokens: 2500,
                      cacheReadTokens: 0,
                      cacheWriteTokens: 0,
                      costUsd: 0.15,
                      unpricedCalls: 0,
                    },
                    firstRecordedAt: '2026-12-01T10:00:00Z',
                    monthByFeature: [
                      {
                        feature: 'chat',
                        calls: 5,
                        inputTokens: 5000,
                        outputTokens: 1000,
                        cacheReadTokens: 0,
                        cacheWriteTokens: 0,
                        costUsd: 0.08,
                        unpricedCalls: 0,
                      },
                    ],
                    monthByModel: [
                      {
                        model: 'claude-sonnet-4-5',
                        calls: 10,
                        inputTokens: 10_000,
                        outputTokens: 2500,
                        cacheReadTokens: 0,
                        cacheWriteTokens: 0,
                        costUsd: 0.15,
                        unpricedCalls: 0,
                      },
                    ],
                  },
                }
              }
              return { ok: true, value: [] }
            }
          },
        },
      ) as never,
    })

    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithProviders(
      <>
        <StatusBar />
        <AiUsageDialog open onClose={() => undefined} />
      </>,
    )

    await waitFor(() => {
      expect(screen.getByText('claude-sonnet-4-5')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Purger' })).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Purger' }))
    await waitFor(() => {
      expect(purgeMock).toHaveBeenCalledWith({ keepMonths: 3 })
      expect(screen.getByText('4 entrée(s) supprimée(s).')).toBeInTheDocument()
    })
  })
})
