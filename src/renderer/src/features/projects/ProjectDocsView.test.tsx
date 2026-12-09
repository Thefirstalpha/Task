import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeTaskApi } from '../../test/fake-api'
import { ProjectDocsView } from './ProjectDocsView'

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

describe('ProjectDocsView', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche le sommaire, une page sélectionnée et une proposition IA de documentation', async () => {
    const applyMock = vi.fn(async () => {
      await Promise.resolve()
      return { ok: true, value: { createdPageIds: ['d2'] } }
    })
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => {
            if (prop === 'projectDocProposalApply') return applyMock
            return async () => {
              await Promise.resolve()
              if (prop === 'projectDocsList') {
                return {
                  ok: true,
                  value: [
                    {
                      id: 'd1',
                      projectId: 'p1',
                      parentId: null,
                      title: 'Architecture',
                      bodyMarkdown: '# Vue globale\n\nContenu',
                      position: 0,
                      createdAt: '2026-12-01T00:00:00Z',
                      updatedAt: '2026-12-01T00:00:00Z',
                    },
                  ],
                }
              }
              if (prop === 'projectDocProposalGet') {
                return {
                  ok: true,
                  value: {
                    model: 'claude-sonnet-4-5',
                    generatedAt: '2026-12-02T10:00:00Z',
                    summary: 'Ajout section déploiement',
                    operations: [
                      {
                        kind: 'create_page',
                        parentId: null,
                        title: 'Déploiement',
                        bodyMarkdown: '# Procédure',
                        reason: 'Nouveau guide',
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

    renderWithQuery(
      <ProjectDocsView projectId="p1" projectUpdatedAt="2026-12-02T10:00:00Z" initialDocId="d1" />,
    )

    await waitFor(() => {
      // Page affichée en lecture par défaut : titre et contenu rendus, pas de champ d'édition.
      expect(screen.getByRole('heading', { name: 'Architecture' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Vue globale' })).toBeInTheDocument()
      expect(screen.getByText(/Ajout section déploiement/i)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /appliquer/i }))
    await waitFor(() => {
      expect(applyMock).toHaveBeenCalled()
    })
  })
})
