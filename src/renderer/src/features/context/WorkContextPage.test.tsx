import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorkspaceClient } from '@shared/workspace/api'
import type { WorkContext } from '@shared/work-context'
import { clearAllDrafts } from '../../lib/form-draft'
import { createFakeTaskApi } from '../../test/fake-api'
import WorkContextPage from './WorkContextPage'
import { WORK_CONTEXT_TEMPLATE } from './work-context-template'

function setup(initial: WorkContext) {
  let stored = initial
  const save = vi.fn((input: { contentMarkdown: string }) => {
    stored = { contentMarkdown: input.contentMarkdown, updatedAt: '2026-12-10T09:30:00.000Z' }
    return stored
  })
  const { api } = createFakeTaskApi({
    workspace: new Proxy(
      {},
      {
        get: (_target, prop) => async (input: { contentMarkdown: string }) => {
          await Promise.resolve()
          if (prop === 'workContextGet') return { ok: true, value: stored }
          if (prop === 'workContextSave') return { ok: true, value: save(input) }
          return { ok: true, value: null }
        },
      },
    ) as WorkspaceClient,
  })
  Object.defineProperty(window, 'task', { value: api, configurable: true })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <WorkContextPage />
    </QueryClientProvider>,
  )
  return { save }
}

describe('WorkContextPage', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    clearAllDrafts()
  })

  it('propose un modèle, enregistre le contexte et revient en lecture', async () => {
    const { save } = setup({ contentMarkdown: '', updatedAt: null })

    fireEvent.click(await screen.findByRole('button', { name: /Partir d’un modèle/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Markdown' }))
    expect(screen.getByRole('textbox', { name: 'Contenu Markdown' })).toHaveValue(
      WORK_CONTEXT_TEMPLATE,
    )
    fireEvent.change(screen.getByRole('textbox', { name: 'Contenu Markdown' }), {
      target: { value: '## Mon rôle\n\n- Architecte réseau DDI' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        contentMarkdown: '## Mon rôle\n\n- Architecte réseau DDI',
      }),
    )
    expect(await screen.findByRole('heading', { name: 'Mon rôle' })).toBeInTheDocument()
    expect(screen.getByText('Architecte réseau DDI')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Modifier/ })).toBeInTheDocument()
  })

  it('bloque l’enregistrement au-delà de la taille transmise et annule sans rien enregistrer', async () => {
    const { save } = setup({ contentMarkdown: 'Chef de projet', updatedAt: '2026-12-01T08:00:00Z' })

    fireEvent.click(await screen.findByRole('button', { name: /Modifier/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Markdown' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Contenu Markdown' }), {
      target: { value: 'x'.repeat(8001) },
    })
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent(/raccourcis-le/)

    fireEvent.click(screen.getByRole('button', { name: /Annuler/ }))
    expect(screen.getByText('Chef de projet')).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })
})
