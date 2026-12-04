import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { createFakeTaskApi } from '../../test/fake-api'
import { SourceDetailDialog } from './SourceDetailDialog'

function renderWithProviders(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('SourceDetailDialog', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche le détail complet d’une source brute', async () => {
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => async () => {
            await Promise.resolve()
            if (prop === 'sourceGet') {
              return {
                ok: true,
                value: {
                  id: 's1',
                  kind: 'email',
                  title: 'Source brute test',
                  senderOrAuthor: 'alice@corp.test',
                  participants: ['alice@corp.test'],
                  occurredAt: '2026-12-02',
                  status: 'pending',
                  rawText: 'Contenu complet de la source.',
                  contentHash: 'a'.repeat(64),
                  externalRef: 'ref-1',
                  attachments: [],
                  createdAt: '2026-12-02T10:00:00Z',
                  updatedAt: '2026-12-02T10:00:00Z',
                },
              }
            }
            return { ok: true, value: [] }
          },
        },
      ) as never,
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    renderWithProviders(<SourceDetailDialog sourceId="s1" onClose={() => undefined} />)

    await waitFor(() => {
      expect(screen.getByText('Source brute test')).toBeInTheDocument()
      expect(screen.getByText('Contenu complet de la source.')).toBeInTheDocument()
    })
    expect(screen.getByRole('link', { name: /Relancer l’analyse/ })).toHaveAttribute(
      'href',
      '/inbox?id=s1',
    )
  })
})
