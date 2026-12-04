import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SourceExtract } from '@shared/ai/extract'
import { createFakeTaskApi } from '../../test/fake-api'
import { SourceExtractView } from './SourceExtractView'

const extract: SourceExtract = {
  docType: 'backlog',
  summary: 'Backlog du projet DDI.',
  tables: [
    {
      key: 't1',
      origin: 'backlog.xlsx',
      title: 'Fonctionnalités',
      columns: ['Domaine', 'Fonctionnalité'],
      rows: [['IPAM', 'Réconciliation automatique']],
      rowKind: 'feature',
      description: 'Liste des fonctionnalités',
    },
  ],
  items: [
    {
      key: 'i1',
      kind: 'decision',
      title: 'Outil unique',
      details: 'Un seul DDI',
      attributes: { horizon: 'T1 2027' },
      excerpt: 'un DDI unifié',
    },
    {
      key: 'i2',
      kind: 'risk',
      title: 'Migration des zones',
      details: '',
      attributes: {},
      excerpt: '',
    },
  ],
  entities: [{ name: 'NetBox', kind: 'system', role: '' }],
  dates: [{ date: '2027-03-31', label: 'Fin du lot 1', excerpt: '' }],
  model: 'claude-sonnet-4-5',
  generatedAt: '2026-12-04T08:00:00.000Z',
  editedByUser: false,
}

function renderView(save: (input: unknown) => void) {
  const { api } = createFakeTaskApi({
    workspace: new Proxy(
      {},
      {
        get: (_target, prop) => async (input: unknown) => {
          await Promise.resolve()
          if (prop === 'sourceExtractGet') return { ok: true, value: extract }
          if (prop === 'sourceExtractSave') {
            save(input)
            return { ok: true, value: null }
          }
          return { ok: true, value: [] }
        },
      },
    ) as never,
  })
  Object.defineProperty(window, 'task', { value: api, configurable: true })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <SourceExtractView sourceId="019abcde-0000-7000-8000-000000000010" />
    </QueryClientProvider>,
  )
}

describe('SourceExtractView', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche les éléments par nature, leurs extraits, les tableaux, personnes et dates', async () => {
    renderView(() => undefined)
    await waitFor(() => {
      expect(screen.getByText('Outil unique')).toBeInTheDocument()
    })
    expect(screen.getByText('Décisions (1)')).toBeInTheDocument()
    expect(screen.getByText('Risques (1)')).toBeInTheDocument()
    expect(screen.getByText('un DDI unifié')).toBeInTheDocument()
    expect(screen.getByText('T1 2027')).toBeInTheDocument()
    expect(screen.getByText('Réconciliation automatique')).toBeInTheDocument()
    expect(screen.getByText('NetBox')).toBeInTheDocument()
    expect(screen.getByText(/Fin du lot 1/)).toBeInTheDocument()
    expect(screen.getByText(/Structurée par l’IA/)).toBeInTheDocument()
  })

  it('enregistre une correction (élément retiré, type de document) comme fiche corrigée', async () => {
    const save = vi.fn<(input: unknown) => void>()
    renderView(save)
    await waitFor(() => {
      expect(screen.getByText('Migration des zones')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Retirer « Migration des zones »' }))
    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1)
    })
    const first = save.mock.calls[0]?.[0] as { extract: SourceExtract }
    expect(first.extract.items.map((item) => item.key)).toEqual(['i1'])
    expect(first.extract.editedByUser).toBe(true)

    fireEvent.change(screen.getByLabelText('Type de document'), { target: { value: 'report' } })
    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(2)
    })
    const second = save.mock.calls[1]?.[0] as { extract: SourceExtract }
    expect(second.extract.docType).toBe('report')

    fireEvent.click(screen.getByRole('button', { name: 'Modifier « Outil unique »' }))
    fireEvent.change(screen.getByLabelText('Titre de l’élément'), {
      target: { value: 'Outil DDI unique' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Enregistrer/ }))
    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(3)
    })
    const third = save.mock.calls[2]?.[0] as { extract: SourceExtract }
    expect(third.extract.items[0]?.title).toBe('Outil DDI unique')
  })
})
