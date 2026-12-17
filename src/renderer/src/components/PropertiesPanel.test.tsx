import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EntityProperty } from '@shared/properties'
import { createFakeTaskApi } from '../test/fake-api'
import { PropertiesPanel } from './PropertiesPanel'

const P1 = '019abcde-0000-7000-8000-000000000001'

const property = (overrides: Partial<EntityProperty>): EntityProperty => ({
  id: '019abcde-0000-7000-8000-000000000050',
  entityKind: 'project',
  entityId: P1,
  key: 'Budget',
  type: 'number',
  value: 120000,
  visibility: 'visible',
  origin: 'user',
  sourceId: null,
  createdAt: '',
  updatedAt: '',
  ...overrides,
})

function setup(calls: Array<[string, unknown]>, onParentSubmit?: () => void) {
  const { api } = createFakeTaskApi({
    workspace: new Proxy(
      {},
      {
        get: (_target, prop: string) => async (input: unknown) => {
          await Promise.resolve()
          calls.push([prop, input])
          if (prop === 'entityPropertiesList') {
            return {
              ok: true,
              value: [
                property({}),
                property({
                  id: '019abcde-0000-7000-8000-000000000051',
                  key: 'confiance',
                  value: 0.8,
                  visibility: 'hidden',
                  origin: 'ai',
                }),
              ],
            }
          }
          if (prop === 'entityPropertyKeys') {
            return { ok: true, value: [{ key: 'Mise en production', type: 'date', count: 3 }] }
          }
          if (prop === 'entityPropertySet') return { ok: true, value: { id: 'new' } }
          return { ok: true, value: null }
        },
      },
    ) as never,
  })
  Object.defineProperty(window, 'task', { value: api, configurable: true })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      {onParentSubmit ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            onParentSubmit()
          }}
        >
          <PropertiesPanel entityKind="project" entityId={P1} />
        </form>
      ) : (
        <PropertiesPanel entityKind="project" entityId={P1} />
      )}
    </QueryClientProvider>,
  )
}

describe('PropertiesPanel', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('masque les métadonnées cachées par défaut et les affiche à la demande', async () => {
    setup([])
    expect(await screen.findByText('Budget')).toBeInTheDocument()
    expect(screen.queryByText('confiance')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Afficher les métadonnées cachées \(1\)/ }))
    expect(screen.getByText('confiance')).toBeInTheDocument()
    expect(screen.getByText('(IA)')).toBeInTheDocument()
  })

  it('ajoute une propriété libre en déduisant son type de la valeur', async () => {
    const calls: Array<[string, unknown]> = []
    setup(calls)
    await screen.findByText('Budget')
    fireEvent.click(screen.getByRole('button', { name: /Propriété/ }))
    fireEvent.change(screen.getByLabelText('Nom de la propriété'), {
      target: { value: 'Domaines' },
    })
    fireEvent.change(screen.getByLabelText('Valeur de la propriété'), {
      target: { value: 'IPAM, DHCP, DNS' },
    })
    expect(screen.getByLabelText('Type de la propriété')).toHaveValue('list')
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => {
      expect(calls).toContainEqual([
        'entityPropertySet',
        {
          entityKind: 'project',
          entityId: P1,
          key: 'Domaines',
          type: 'list',
          value: ['IPAM', 'DHCP', 'DNS'],
        },
      ])
    })
  })

  it('ajoute une propriété depuis le formulaire d’une tâche sans soumettre ce dernier', async () => {
    const calls: Array<[string, unknown]> = []
    const parentSubmit = vi.fn()
    setup(calls, parentSubmit)
    await screen.findByText('Budget')
    fireEvent.click(screen.getByRole('button', { name: /Propriété/ }))
    fireEvent.change(screen.getByLabelText('Nom de la propriété'), {
      target: { value: 'Responsable' },
    })
    const valueInput = screen.getByLabelText('Valeur de la propriété')
    fireEvent.change(valueInput, { target: { value: 'Alice' } })
    fireEvent.keyDown(valueInput, { key: 'Enter' })
    await waitFor(() => {
      expect(calls.some(([name]) => name === 'entityPropertySet')).toBe(true)
    })
    expect(parentSubmit).not.toHaveBeenCalled()
  })
})
