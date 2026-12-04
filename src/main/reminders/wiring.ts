/** Branche le planificateur de rappels sur les vrais services (données, IA, notification). */
import { BrowserWindow, Notification } from 'electron'
import type { ReminderItem } from '../ai/reminders'
import type { AiService } from '../ai/service'
import { logger } from '../logger'
import type { SettingsStore } from '../settings/settings-store'
import type { VaultManager } from '../vault/vault-manager'
import { formatLocalDateTimeFr } from '@shared/scheduled-reminders'
import { ReminderScheduler } from './scheduler'
import { ScheduledReminderRunner } from './scheduled'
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

export interface ScheduledReminderWiring {
  vault: Pick<VaultManager, 'status' | 'workspace'>
  openTask: (taskId: string) => void
  focusApp: () => void
}

/** Rappels programmés (ADR-029) : indépendants du réglage des rappels horaires par l'IA. */
export function startScheduledReminders({
  vault,
  openTask,
  focusApp,
}: ScheduledReminderWiring): ScheduledReminderRunner {
  const runner = new ScheduledReminderRunner({
    isVaultReady: () => vault.status().state === 'ready',
    listActive: async () => {
      const result = await vault.workspace('scheduledRemindersList', {})
      return result.ok ? result.value : []
    },
    markFired: async (ids, now) => {
      await vault.workspace('scheduledRemindersFire', { ids, now })
    },
    detectSharing: detectTeamsSharing,
    notify: (reminder, lateSince) => {
      if (!Notification.isSupported()) return
      const context = reminder.taskTitle ?? reminder.projectName
      const lines = [
        reminder.message || (context ? `À propos de : ${context}` : ''),
        lateSince ? `En retard : prévu le ${formatLocalDateTimeFr(lateSince)}.` : '',
      ].filter((line) => line !== '')
      const notification = new Notification({
        title: `Rappel — ${reminder.title}`,
        body: lines.join('\n') || 'Rappel programmé dans Task.',
      })
      notification.on('click', () => {
        if (reminder.taskId) openTask(reminder.taskId)
        else focusApp()
      })
      notification.show()
    },
    clock: () => Date.now(),
    log: (message) => logger.info(message),
  })
  runner.start()
  // Premier passage immédiat : un rappel manqué pendant la fermeture s'affiche à l'ouverture.
  void runner.tick()
  return runner
}

/** Ramène la fenêtre principale au premier plan. */
export function focusAppWindow(): void {
  const window = BrowserWindow.getAllWindows()[0]
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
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
