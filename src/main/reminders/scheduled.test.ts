import { describe, expect, it, vi } from 'vitest'
import type { ScheduledReminder } from '@shared/scheduled-reminders'
import { ScheduledReminderRunner, type ScheduledReminderDeps } from './scheduled'
import type { SharingState } from './sharing-detector'

function reminder(id: string, nextAt: string, active = true): ScheduledReminder {
  return {
    id,
    title: `Rappel ${id}`,
    message: '',
    taskId: null,
    taskTitle: null,
    projectId: null,
    projectName: null,
    nextAt,
    repeat: 'none',
    intervalMinutes: null,
    untilAt: null,
    active,
    lastFiredAt: null,
    origin: 'user',
    createdAt: '',
    updatedAt: '',
  }
}

function setup(reminders: ScheduledReminder[], sharing: SharingState = 'not-sharing') {
  const notify = vi.fn<ScheduledReminderDeps['notify']>()
  const markFired = vi.fn<ScheduledReminderDeps['markFired']>(async () => {
    await Promise.resolve()
  })
  const runner = new ScheduledReminderRunner({
    isVaultReady: () => true,
    listActive: async () => Promise.resolve(reminders),
    markFired,
    detectSharing: async () => Promise.resolve(sharing),
    notify,
    // 4 décembre 2026, 15 h 30 locales.
    clock: () => new Date(2026, 11, 4, 15, 30).getTime(),
    log: () => undefined,
  })
  return { runner, notify, markFired }
}

describe('ScheduledReminderRunner', () => {
  it('affiche les rappels échus, signale ceux en retard et les marque affichés', async () => {
    const { runner, notify, markFired } = setup([
      reminder('a', '2026-12-04T15:30'),
      reminder('b', '2026-12-04T09:00'),
      reminder('c', '2026-12-04T16:00'),
      reminder('d', '2026-12-04T10:00', false),
    ])
    expect(await runner.tick()).toEqual({ status: 'notified', count: 2 })
    expect(notify.mock.calls.map(([item, late]) => [item.id, late])).toEqual([
      ['a', null],
      ['b', '2026-12-04T09:00'],
    ])
    expect(markFired).toHaveBeenCalledWith(['a', 'b'], '2026-12-04T15:30')
  })

  it('diffère pendant un partage Teams, sans rien marquer', async () => {
    const { runner, notify, markFired } = setup([reminder('a', '2026-12-04T15:00')], 'sharing')
    expect(await runner.tick()).toEqual({ status: 'deferred', count: 1 })
    expect(notify).not.toHaveBeenCalled()
    expect(markFired).not.toHaveBeenCalled()
  })

  it('affiche quand la détection du partage est impossible', async () => {
    const { runner, notify } = setup([reminder('a', '2026-12-04T15:00')], 'unknown')
    expect(await runner.tick()).toEqual({ status: 'notified', count: 1 })
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('ne fait rien sans rappel échu', async () => {
    const { runner } = setup([reminder('a', '2026-12-05T09:00')])
    expect(await runner.tick()).toEqual({ status: 'skipped', reason: 'nothing-due' })
  })
})
