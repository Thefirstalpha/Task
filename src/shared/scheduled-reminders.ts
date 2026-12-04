/**
 * Rappels programmés (ADR-029) : à une date et heure locales précises, éventuellement répétés.
 * Les instants sont des dates-heures locales `AAAA-MM-JJTHH:MM`, comme l'échéance des tâches
 * (date et heure locales, ADR-020) : un rappel « à 9 h » reste à 9 h après un changement d'heure.
 */

export const REMINDER_REPEATS = ['none', 'interval', 'daily', 'weekdays', 'weekly'] as const
export type ReminderRepeat = (typeof REMINDER_REPEATS)[number]

export const REMINDER_ORIGINS = ['user', 'ai'] as const
export type ReminderOrigin = (typeof REMINDER_ORIGINS)[number]

/** Intervalle de répétition en minutes : 5 min au moins (anti-rafale), une semaine au plus. */
export const REMINDER_INTERVAL_LIMITS = { min: 5, max: 7 * 24 * 60 } as const

export const LOCAL_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/

export interface ScheduledReminder {
  id: string
  title: string
  message: string
  taskId: string | null
  taskTitle: string | null
  projectId: string | null
  projectName: string | null
  /** Prochaine occurrence, date-heure locale `AAAA-MM-JJTHH:MM`. */
  nextAt: string
  repeat: ReminderRepeat
  intervalMinutes: number | null
  /** Dernière occurrence possible d'une répétition (incluse), ou `null`. */
  untilAt: string | null
  active: boolean
  lastFiredAt: string | null
  origin: ReminderOrigin
  createdAt: string
  updatedAt: string
}

export function parseLocalDateTime(value: string): Date | null {
  const match = LOCAL_DATETIME_PATTERN.exec(value)
  if (!match) return null
  const [, y, m, d, hh, mm] = match.map(Number)
  const date = new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0, 0)
  // Refuse les dates impossibles (31 février…) que `Date` corrigerait silencieusement.
  if (date.getFullYear() !== y || date.getMonth() !== (m ?? 1) - 1 || date.getDate() !== d) {
    return null
  }
  return date
}

export function isValidLocalDateTime(value: string): boolean {
  return parseLocalDateTime(value) !== null
}

export function localDateTimeOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const isWeekday = (date: Date) => date.getDay() >= 1 && date.getDay() <= 5

function step(date: Date, repeat: ReminderRepeat, intervalMinutes: number | null): Date {
  const next = new Date(date)
  if (repeat === 'interval') next.setTime(next.getTime() + (intervalMinutes ?? 60) * 60_000)
  else if (repeat === 'weekly') next.setDate(next.getDate() + 7)
  else next.setDate(next.getDate() + 1)
  return next
}

/** Premier instant de la série : un rappel « jours ouvrés » posé un samedi part le lundi. */
export function alignToRepeat(at: string, repeat: ReminderRepeat): string {
  const date = parseLocalDateTime(at)
  if (!date || repeat !== 'weekdays') return at
  while (!isWeekday(date)) date.setDate(date.getDate() + 1)
  return localDateTimeOf(date)
}

/**
 * Occurrence suivante d'une série strictement après `now` (les occurrences manquées, application
 * fermée, ne sont pas rejouées une à une). `null` : rappel unique, ou fin de série dépassée.
 */
export function nextOccurrence(
  at: string,
  repeat: ReminderRepeat,
  intervalMinutes: number | null,
  now: string,
  untilAt: string | null = null,
): string | null {
  if (repeat === 'none') return null
  const start = parseLocalDateTime(at)
  const current = parseLocalDateTime(now)
  if (!start || !current) return null
  let next: Date
  if (repeat === 'interval') {
    const stepMs = Math.max(intervalMinutes ?? 60, REMINDER_INTERVAL_LIMITS.min) * 60_000
    const elapsed = current.getTime() - start.getTime()
    const count = elapsed < 0 ? 1 : Math.floor(elapsed / stepMs) + 1
    next = new Date(start.getTime() + count * stepMs)
  } else {
    next = step(start, repeat, intervalMinutes)
    while (next <= current || (repeat === 'weekdays' && !isWeekday(next))) {
      next = step(next, repeat, intervalMinutes)
    }
  }
  const nextText = localDateTimeOf(next)
  return untilAt && nextText > untilAt ? null : nextText
}

/** Libellé français d'une répétition (« tous les jours ouvrés », « toutes les 2 h »…). */
export function describeRepeat(repeat: ReminderRepeat, intervalMinutes: number | null): string {
  switch (repeat) {
    case 'none':
      return 'une fois'
    case 'daily':
      return 'tous les jours'
    case 'weekdays':
      return 'tous les jours ouvrés'
    case 'weekly':
      return 'toutes les semaines'
    case 'interval': {
      const minutes = intervalMinutes ?? 60
      if (minutes % 60 === 0)
        return minutes === 60 ? 'toutes les heures' : `toutes les ${minutes / 60} h`
      return `toutes les ${minutes} min`
    }
  }
}

/** « 12/12/2026 à 15:00 » pour l'affichage d'une date-heure locale. */
export function formatLocalDateTimeFr(value: string): string {
  const match = LOCAL_DATETIME_PATTERN.exec(value)
  if (!match) return value
  const [, y, m, d, hh, mm] = match
  return `${d}/${m}/${y} à ${hh}:${mm}`
}
