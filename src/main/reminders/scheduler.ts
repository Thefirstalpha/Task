/**
 * Rappels horaires : un tick au passage de chaque heure locale (jamais au démarrage), tant que
 * l'application est ouverte. Toutes les dépendances (données, IA, partage, notification) sont
 * injectées pour être testées sans Electron.
 */
import {
  isDueForReminder,
  selectCandidates,
  dueKeyOf,
  type ReminderCandidate,
  type ReminderKind,
  type ReminderState,
  type ReminderTask,
} from './reminder-rules'
import type { SharingState } from './sharing-detector'
import type { ReminderItem } from '../ai/reminders'

export const TICK_INTERVAL_MS = 30_000

export interface ReminderDeps {
  isEnabled: () => boolean
  isVaultReady: () => boolean
  listTasks: () => Promise<ReminderTask[]>
  listStates: () => Promise<Map<string, ReminderState>>
  planItems: (candidates: readonly ReminderCandidate[]) => Promise<ReminderItem[]>
  detectSharing: () => Promise<SharingState>
  recordShown: (items: { taskId: string; kind: ReminderKind; dueKey: string }[]) => Promise<void>
  notify: (lines: string[], firstTaskId: string) => void
  clock: () => number
  log: (message: string) => void
}

export type TickOutcome =
  | {
      status: 'skipped'
      reason: 'startup' | 'same-hour' | 'disabled' | 'vault-locked' | 'busy' | 'nothing-due'
    }
  | { status: 'deferred'; sharing: SharingState; count: number }
  | { status: 'notified'; count: number; sharing: SharingState }

/** Clé d'heure locale « AAAA-MM-JJ HH » : change exactement une fois par heure. */
export function hourKeyOf(clock: number): string {
  const d = new Date(clock)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}`
}

/**
 * Décision de partage : pendant un partage Teams, rien ne s'affiche — sauf une tâche critique si
 * l'état est inconnu (détection impossible). Pas de partage : tout s'affiche.
 */
export function visibleItems<T extends { kind: ReminderKind }>(
  items: readonly T[],
  sharing: SharingState,
): T[] {
  if (sharing === 'not-sharing') return [...items]
  if (sharing === 'unknown') return items.filter((item) => item.kind === 'critical')
  return []
}

export class ReminderScheduler {
  private lastHour: string | null = null
  private busy = false
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(private readonly deps: ReminderDeps) {}

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => {
      void this.tick()
    }, TICK_INTERVAL_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  async tick(): Promise<TickOutcome> {
    const clock = this.deps.clock()
    const hour = hourKeyOf(clock)
    if (this.lastHour === null) {
      // Pas de rappel au démarrage : le premier passage d'heure suivant déclenche le premier tick.
      this.lastHour = hour
      return { status: 'skipped', reason: 'startup' }
    }
    if (hour === this.lastHour) return { status: 'skipped', reason: 'same-hour' }
    this.lastHour = hour
    if (!this.deps.isEnabled()) return { status: 'skipped', reason: 'disabled' }
    if (!this.deps.isVaultReady()) return { status: 'skipped', reason: 'vault-locked' }
    if (this.busy) return { status: 'skipped', reason: 'busy' }

    this.busy = true
    try {
      const [tasks, states] = await Promise.all([this.deps.listTasks(), this.deps.listStates()])
      const due = selectCandidates(tasks, clock).filter((c) =>
        isDueForReminder(c, states.get(c.id), clock),
      )
      if (due.length === 0) return { status: 'skipped', reason: 'nothing-due' }

      const planned = await this.deps.planItems(due)
      const kindOf = new Map(due.map((c) => [c.id, c.kind] as const))
      const candidates = planned
        .filter((item) => kindOf.has(item.taskId))
        .map((item) => ({ ...item, kind: kindOf.get(item.taskId) as ReminderKind }))

      const sharing = await this.deps.detectSharing()
      const shown = visibleItems(candidates, sharing)
      if (shown.length === 0) {
        this.deps.log(`[Rappels] ${candidates.length} rappel(s) reporté(s) (partage : ${sharing}).`)
        return { status: 'deferred', sharing, count: candidates.length }
      }

      const dueByTask = new Map(due.map((c) => [c.id, dueKeyOf(c)] as const))
      this.deps.notify(
        shown.map((item) => item.message),
        shown[0]?.taskId ?? '',
      )
      await this.deps.recordShown(
        shown.map((item) => ({
          taskId: item.taskId,
          kind: item.kind,
          dueKey: dueByTask.get(item.taskId) ?? '',
        })),
      )
      return { status: 'notified', count: shown.length, sharing }
    } finally {
      this.busy = false
    }
  }
}
