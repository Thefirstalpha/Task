import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ScheduledReminder } from '@shared/scheduled-reminders'
import { createFakeTaskApi } from '../../test/fake-api'
import { ScheduledRemindersCard } from './ScheduledRemindersCard'

const existing: ScheduledReminder = {
  id: '019abcde-0000-7000-8000-000000000030',
  title: 'Point hebdo',
  message: 'Préparer les chiffres',
  taskId: null,
  taskTitle: null,
  projectId: null,
  projectName: 'DDI',
  nextAt: '2026-12-07T09:00',
  repeat: 'weekly',
  intervalMinutes: null,
  untilAt: null,
  active: true,
  lastFiredAt: null,
  origin: 'ai',
  createdAt: '',
  updatedAt: '',
}

function setup(calls: Array<[string, unknown]>) {
  const { api } = createFakeTaskApi({
    workspace: new Proxy(
      {},
      {
        get: (_target, prop: string) => async (input: unknown) => {
          await Promise.resolve()
          calls.push([prop, input])
          if (prop === 'scheduledRemindersList') return { ok: true, value: [existing] }
          if (prop === 'scheduledReminderCreate') return { ok: true, value: { id: 'new' } }
          return { ok: true, value: null }
        },
      },
    ) as never,
  })
  Object.defineProperty(window, 'task', { value: api, configurable: true })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ScheduledRemindersCard />
    </QueryClientProvider>,
  )
}

describe('ScheduledRemindersCard', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('liste les rappels, les met en pause et en programme un nouveau à intervalle', async () => {
    const calls: Array<[string, unknown]> = []
    setup(calls)

    expect(await screen.findByText('Point hebdo')).toBeInTheDocument()
    expect(screen.getByText(/07\/12\/2026 à 09:00/)).toBeInTheDocument()
    expect(screen.getByText(/toutes les semaines · proposé par l’IA/)).toBeInTheDocument()
    expect(screen.getByText('À propos de : DDI')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mettre en pause « Point hebdo »' }))
    await waitFor(() => {
      expect(calls).toContainEqual(['scheduledReminderUpdate', { id: existing.id, active: false }])
    })

    fireEvent.click(screen.getByRole('button', { name: /Nouveau rappel/ }))
    fireEvent.change(screen.getByLabelText('Rappel'), { target: { value: 'Boire de l’eau' } })
    fireEvent.change(screen.getByLabelText('Date et heure'), {
      target: { value: '2026-12-04T16:00' },
    })
    fireEvent.change(screen.getByLabelText('Répétition'), { target: { value: 'interval' } })
    fireEvent.change(screen.getByLabelText('Toutes les (min)'), { target: { value: '90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Programmer' }))

    await waitFor(() => {
      expect(calls).toContainEqual([
        'scheduledReminderCreate',
        {
          title: 'Boire de l’eau',
          message: '',
          at: '2026-12-04T16:00',
          repeat: 'interval',
          intervalMinutes: 90,
        },
      ])
    })
  })
})
