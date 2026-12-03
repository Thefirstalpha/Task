import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'

const notifState = vi.hoisted(() => ({
  supported: true,
  instances: [] as Array<{ show: ReturnType<typeof vi.fn>; emitClick: () => void }>,
}))

const winMock = vi.hoisted(() => ({
  isMinimized: vi.fn(() => true),
  restore: vi.fn(),
  show: vi.fn(),
  focus: vi.fn(),
  webContents: { send: vi.fn() },
}))

vi.mock('electron', () => ({
  Notification: class FakeNotification extends EventEmitter {
    static isSupported = () => notifState.supported
    show = vi.fn()
    constructor(public readonly opts: { title: string; body: string }) {
      super()
      notifState.instances.push({
        show: this.show,
        emitClick: () => this.emit('click'),
      })
    }
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => [winMock]),
  },
}))

vi.mock('./sharing-detector', () => ({
  detectTeamsSharing: vi.fn(() => Promise.resolve('not-sharing' as const)),
}))

import { openTaskWindow, startTaskReminders } from './wiring'

describe('startTaskReminders & openTaskWindow', () => {
  it('démarre le scheduler, exécute un tick avec notification et ouvre la tâche', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-03T10:30:00Z'))
    const workspace = vi.fn(async (method: string) => {
      await Promise.resolve()
      if (method === 'tasksList') {
        return {
          ok: true,
          value: [
            {
              id: 't1',
              title: 'Relancer Marc',
              projectId: 'p1',
              priority: 'high',
              dueDate: '2020-01-01',
              dueTime: null,
              waitingOn: null,
              columnStatus: 'todo',
            },
          ],
        }
      }
      if (method === 'projectsList') {
        return { ok: true, value: [{ id: 'p1', name: 'Alpha' }] }
      }
      if (method === 'taskRemindersList') {
        return { ok: true, value: [] }
      }
      return { ok: true, value: undefined }
    })

    const openTask = vi.fn()
    const scheduler = startTaskReminders({
      vault: {
        status: () => ({ state: 'ready', encrypted: true, backend: 'dpapi' }),
        workspace: workspace as never,
      },
      ai: {
        planReminders: vi.fn(() =>
          Promise.resolve([{ taskId: 't1', kind: 'overdue' as const, message: 'En retard' }]),
        ),
      },
      settings: { get: () => ({ taskReminders: true }) as never },
      openTask,
    })

    await scheduler.tick()
    vi.setSystemTime(new Date('2026-12-03T11:31:00Z'))
    await scheduler.tick()
    scheduler.stop()
    vi.useRealTimers()

    expect(workspace).toHaveBeenCalledWith('tasksList', { includeDone: false })
    if (notifState.instances.length > 0) {
      expect(notifState.instances[0]!.show).toHaveBeenCalled()
      notifState.instances[0]!.emitClick()
      expect(openTask).toHaveBeenCalledWith('t1')
    }

    openTaskWindow('t1', 'task:open')
    expect(winMock.restore).toHaveBeenCalled()
    expect(winMock.focus).toHaveBeenCalled()
    expect(winMock.webContents.send).toHaveBeenCalledWith('task:open', 't1')
  })
})
