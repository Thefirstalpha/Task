/**
 * Rappels programmés (ADR-029) : vérifiés toutes les 30 s tant que l'application est ouverte. Un
 * rappel échu s'affiche en notification puis passe à son occurrence suivante. Pendant un partage
 * Teams, il est différé jusqu'à la fin du partage (son texte ne doit pas apparaître à l'écran).
 * Un rappel manqué (application fermée) s'affiche à la réouverture, marqué « en retard ».
 */
import {
  localDateTimeOf,
  parseLocalDateTime,
  type ScheduledReminder,
} from '@shared/scheduled-reminders'
import type { SharingState } from './sharing-detector'

export const SCHEDULED_TICK_MS = 30_000
/** Au-delà, un rappel affiché est signalé comme en retard. */
export const LATE_AFTER_MS = 10 * 60_000
/** Notifications affichées par passage, pour éviter une rafale après une longue absence. */
export const MAX_NOTIFICATIONS_PER_TICK = 5

export interface ScheduledReminderDeps {
  isVaultReady: () => boolean
  listActive: () => Promise<ScheduledReminder[]>
  markFired: (ids: string[], now: string) => Promise<void>
  detectSharing: () => Promise<SharingState>
  notify: (reminder: ScheduledReminder, lateSince: string | null) => void
  clock: () => number
  log: (message: string) => void
}

export type ScheduledTickOutcome =
  | { status: 'skipped'; reason: 'vault-locked' | 'busy' | 'nothing-due' }
  | { status: 'deferred'; count: number }
  | { status: 'notified'; count: number }

export class ScheduledReminderRunner {
  private busy = false
  private timer: ReturnType<typeof setInterval> | null = null
  private deferredLogged = false

  constructor(private readonly deps: ScheduledReminderDeps) {}

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => {
      void this.tick()
    }, SCHEDULED_TICK_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  async tick(): Promise<ScheduledTickOutcome> {
    if (!this.deps.isVaultReady()) return { status: 'skipped', reason: 'vault-locked' }
    if (this.busy) return { status: 'skipped', reason: 'busy' }
    this.busy = true
    try {
      const clock = this.deps.clock()
      const now = localDateTimeOf(new Date(clock))
      const due = (await this.deps.listActive())
        .filter((reminder) => reminder.active && reminder.nextAt <= now)
        .slice(0, MAX_NOTIFICATIONS_PER_TICK)
      if (due.length === 0) return { status: 'skipped', reason: 'nothing-due' }

      if ((await this.deps.detectSharing()) === 'sharing') {
        if (!this.deferredLogged) {
          this.deps.log(
            `[Rappels programmés] ${due.length} rappel(s) différé(s) : partage en cours.`,
          )
          this.deferredLogged = true
        }
        return { status: 'deferred', count: due.length }
      }
      this.deferredLogged = false

      for (const reminder of due) {
        const planned = parseLocalDateTime(reminder.nextAt)
        const late = planned !== null && clock - planned.getTime() > LATE_AFTER_MS
        this.deps.notify(reminder, late ? reminder.nextAt : null)
      }
      await this.deps.markFired(
        due.map((reminder) => reminder.id),
        now,
      )
      return { status: 'notified', count: due.length }
    } finally {
      this.busy = false
    }
  }
}
