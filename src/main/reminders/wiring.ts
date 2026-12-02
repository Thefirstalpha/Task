/** Branche le planificateur de rappels sur les vrais services (données, IA, notification). */
import { BrowserWindow, Notification } from 'electron'
import type { ReminderItem } from '../ai/reminders'
import type { AiService } from '../ai/service'
import { logger } from '../logger'
import type { SettingsStore } from '../settings/settings-store'
import type { VaultManager } from '../vault/vault-manager'
import { ReminderScheduler } from './scheduler'
import type { ReminderState, ReminderTask } from './reminder-rules'
import { detectTeamsSharing } from './sharing-detector'

export interface ReminderWiring {
  vault: Pick<VaultManager, 'status' | 'workspace'>
  ai: Pick<AiService, 'planReminders'>
  settings: Pick<SettingsStore, 'get'>
  openTask: (taskId: string) => void
}

export function startTaskReminders({
  vault,
  ai,
  settings,
  openTask,
}: ReminderWiring): ReminderScheduler {
  const scheduler = new ReminderScheduler({
    isEnabled: () => settings.get().taskReminders,
    isVaultReady: () => vault.status().state === 'ready',
    listTasks: async (): Promise<ReminderTask[]> => {
      const [tasks, projects] = await Promise.all([
        vault.workspace('tasksList', { includeDone: false }),
        vault.workspace('projectsList', { includeArchived: false }),
      ])
      if (!tasks.ok || !projects.ok) return []
      const names = new Map(projects.value.map((p) => [p.id, p.name]))
      return tasks.value.map((t) => ({
        id: t.id,
        title: t.title,
        projectName: t.projectId ? (names.get(t.projectId) ?? null) : null,
        priority: t.priority,
        dueDate: t.dueDate,
        dueTime: t.dueTime,
        waitingOn: t.waitingOn,
        columnStatus: t.columnStatus,
      }))
    },
    listStates: async (): Promise<Map<string, ReminderState>> => {
      const result = await vault.workspace('taskRemindersList', {})
      if (!result.ok) return new Map()
      return new Map(
        result.value.map((s) => [
          s.taskId,
          { lastNotifiedAt: s.lastNotifiedAt, lastKind: s.lastKind, lastDueKey: s.lastDueKey },
        ]),
      )
    },
    planItems: (candidates): Promise<ReminderItem[]> => ai.planReminders(candidates),
    detectSharing: detectTeamsSharing,
    recordShown: async (items) => {
      await vault.workspace('taskRemindersRecord', { items })
    },
    notify: (lines, firstTaskId) => {
      if (!Notification.isSupported()) return
      const notification = new Notification({
        title: 'Task — rappels',
        body: lines.slice(0, 3).join('\n'),
      })
      notification.on('click', () => openTask(firstTaskId))
      notification.show()
    },
    clock: () => Date.now(),
    log: (message) => logger.info(message),
  })
  scheduler.start()
  return scheduler
}

/** Ramène la fenêtre au premier plan et demande au renderer d'ouvrir la tâche. */
export function openTaskWindow(taskId: string, channel: string): void {
  const window = BrowserWindow.getAllWindows()[0]
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
  window.webContents.send(channel, taskId)
}
