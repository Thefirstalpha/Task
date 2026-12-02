/**
 * Règles dures des rappels de tâches. Pures et sans IA : elles décident seules de ce qui est
 * « critique » (et donc de ce qui peut passer outre le silence pendant un partage d'écran).
 * L'IA ne fait que choisir et rédiger parmi les candidats retenus ici.
 */
import {
  compareDue,
  isDuePast,
  minutesUntilDue,
  todayIsoDate,
  addDaysIso,
  type Clock,
} from '@shared/dates'
import type { TaskPriority } from '@shared/workspace/model'

export type ReminderKind = 'deadline-soon' | 'critical' | 'routine'

export interface ReminderTask {
  id: string
  title: string
  projectName: string | null
  priority: TaskPriority
  dueDate: string | null
  dueTime: string | null
  waitingOn: string
  columnStatus: string
}

export interface ReminderCandidate extends ReminderTask {
  overdue: boolean
  minutesUntilDue: number | null
  kind: ReminderKind
}

export interface ReminderState {
  lastNotifiedAt: string
  lastKind: ReminderKind
  lastDueKey: string
}

/** Échéance avec heure dans cette fenêtre : toujours incluse, une seule fois par échéance. */
export const DEADLINE_SOON_MINUTES = 90
/** Délai minimal entre deux rappels routiniers sur une même tâche. */
export const ROUTINE_COOLDOWN_MS = 3 * 60 * 60 * 1000
export const MAX_CANDIDATES = 30

export const dueKeyOf = (task: Pick<ReminderTask, 'dueDate' | 'dueTime'>): string =>
  task.dueDate ? `${task.dueDate} ${task.dueTime ?? ''}`.trim() : ''

/** Sélectionne les tâches à rappeler, les plus urgentes d'abord. */
export function selectCandidates(
  tasks: readonly ReminderTask[],
  clock: Clock,
): ReminderCandidate[] {
  const today = todayIsoDate(new Date(typeof clock === 'number' ? clock : clock.getTime()))
  const tomorrow = addDaysIso(today, 1)
  const candidates: ReminderCandidate[] = []

  for (const task of tasks) {
    if (task.columnStatus === 'done') continue
    const overdue = isDuePast(task.dueDate, task.dueTime, clock)
    const minutes = minutesUntilDue(task.dueDate, task.dueTime, clock)
    const dueSoon = minutes !== null && minutes <= DEADLINE_SOON_MINUTES && minutes >= 0
    const relevantDay =
      task.dueDate === today || (task.dueDate === tomorrow && task.dueTime !== null)
    const urgentNoDate = task.priority === 'urgent'
    if (!overdue && !relevantDay && !urgentNoDate) continue

    const kind: ReminderKind =
      task.priority === 'urgent' && (overdue || task.dueDate === today || dueSoon)
        ? 'critical'
        : dueSoon
          ? 'deadline-soon'
          : 'routine'
    candidates.push({ ...task, overdue, minutesUntilDue: minutes, kind })
  }

  return candidates
    .sort((a, b) => {
      const byKind = KIND_RANK[a.kind] - KIND_RANK[b.kind]
      if (byKind !== 0) return byKind
      return compareDue(a, b)
    })
    .slice(0, MAX_CANDIDATES)
}

const KIND_RANK: Record<ReminderKind, number> = { critical: 0, 'deadline-soon': 1, routine: 2 }

/**
 * Filtre anti-répétition : un rappel « échéance proche » ne se répète pas pour la même
 * échéance ; les autres attendent le délai de réflexion.
 */
export function isDueForReminder(
  candidate: ReminderCandidate,
  previous: ReminderState | undefined,
  clock: Clock,
): boolean {
  if (!previous) return true
  // Échéance proche : une seule fois par échéance, sans attendre le délai de réflexion.
  if (candidate.kind === 'deadline-soon') {
    return !(previous.lastKind === 'deadline-soon' && previous.lastDueKey === dueKeyOf(candidate))
  }
  const clockMs = typeof clock === 'number' ? clock : clock.getTime()
  const elapsed = clockMs - Date.parse(previous.lastNotifiedAt)
  return elapsed >= ROUTINE_COOLDOWN_MS
}
