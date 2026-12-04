import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiChatPlan } from '@shared/ai/model'
import type { SourceItemSummary } from '@shared/workspace/model'
import { createFakeTaskApi } from '../../test/fake-api'
import { SourceImpactCard } from './SourceImpactCard'

const P1 = '019abcde-0000-7000-8000-000000000001'
const T1 = '019abcde-0000-7000-8000-000000000011'

const source: SourceItemSummary = {
  id: '019abcde-0000-7000-8000-000000000030',
  kind: 'email',
  title: 'Planning DDI',
  senderOrAuthor: '',
  participants: [],
  occurredAt: '2026-12-02',
  rawText: '',
  contentHash: 'a'.repeat(64),
  externalRef: '',
  status: 'processed',
  attachments: [],
  createdAt: '2026-12-02T10:00:00Z',
  updatedAt: '2026-12-02T10:00:00Z',
}

const plan: AiChatPlan = {
  model: 'm',
  generatedAt: '2026-12-04T10:00:00.000Z',
  summary: '- Lot 1 décalé au 15 janvier',
  operations: [
    { kind: 'update_task', taskId: T1, priority: 'high', dueDate: '2027-01-15' },
    {
      kind: 'create_task',
      projectId: P1,
      title: 'Prévenir l’équipe',
      description: '',
      priority: 'medium',
      dueDate: null,
    },
  ],
}

function setup(calls: Array<[string, unknown]>) {
  const { api } = createFakeTaskApi({
    workspace: new Proxy(
      {},
      {
        get: (_target, prop: string) => async (input: unknown) => {
          await Promise.resolve()
          calls.push([prop, input])
          if (prop === 'sourceImpactGet') return { ok: true, value: plan }
          if (prop === 'tasksList') {
            return { ok: true, value: [{ id: T1, title: 'Livrer le lot 1' }] }
          }
          if (prop === 'aiChatApply') {
            return {
              ok: true,
              value: {
                eventIds: [],
                noteIds: [],
                createdTaskIds: [],
                completedTaskIds: [],
                createdDocPageIds: [],
                updatedDocPageIds: [],
                createdReminderIds: [],
                deletedReminderIds: [],
                propertyIds: [],
                updatedTaskIds: [T1],
              },
            }
          }
          return { ok: true, value: null }
        },
      },
    ) as never,
  })
  Object.defineProperty(window, 'task', { value: api, configurable: true })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <SourceImpactCard
        source={source}
        projects={[{ id: P1, name: 'DDI' } as never]}
        aiReady
        run={undefined}
        onRequest={() => undefined}
      />
    </QueryClientProvider>,
  )
}

describe('SourceImpactCard', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('applique seulement les répercussions cochées puis retire la proposition', async () => {
    const calls: Array<[string, unknown]> = []
    setup(calls)

    const update = await screen.findByLabelText(
      'Modifier la tâche « Livrer le lot 1 » : priorité → haute, échéance → 2027-01-15',
    )
    expect(update).toBeChecked()
    expect(screen.getByText('Lot 1 décalé au 15 janvier')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Créer la tâche (DDI) : « Prévenir l’équipe »'))
    fireEvent.click(screen.getByRole('button', { name: /Appliquer la sélection \(1\)/ }))

    await waitFor(() => {
      expect(screen.getByText(/Répercussions appliquées/)).toBeInTheDocument()
    })
    const applied = calls.find(([method]) => method === 'aiChatApply')?.[1] as {
      operations: AiChatPlan['operations']
    }
    expect(applied.operations).toEqual([plan.operations[0]])
    expect(calls.some(([method]) => method === 'sourceImpactDelete')).toBe(true)
  })
})
