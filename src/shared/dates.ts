/** Dates calendaires ISO `AAAA-MM-JJ` (sans décalage de fuseau horaire). */

export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  if (!y || !m || !d) return false
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

export function todayIsoDate(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const FR_SHORT = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

export function formatIsoDateFr(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate
  const [y, m, d] = isoDate.split('-').map(Number)
  return FR_SHORT.format(new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)))
}

/** Heure locale `HH:MM` (24 h). */
export const ISO_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

export function isValidIsoTime(value: string): boolean {
  return ISO_TIME_PATTERN.test(value)
}

/** Ajoute des jours à une date ISO calendaire (sans décalage de fuseau). */
export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days))
  return date.toISOString().slice(0, 10)
}

/** Instant local de l'échéance : l'heure si elle existe, sinon la fin de la journée. */
function dueInstant(dueDate: string, dueTime: string | null): Date {
  const [y, m, d] = dueDate.split('-').map(Number)
  if (dueTime) {
    const [hh, mm] = dueTime.split(':').map(Number)
    return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0, 0)
  }
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 23, 59, 59, 999)
}

/**
 * Tâche en retard : une échéance datée sans heure n'est en retard que le lendemain ;
 * avec une heure, elle l'est dès que l'heure est passée.
 */
/** Horloge : un `Date` ou des millisecondes (une valeur primitive reste mémoïsable côté React). */
export type Clock = Date | number

function clockMs(clock: Clock): number {
  return typeof clock === 'number' ? clock : clock.getTime()
}

export function isDuePast(
  dueDate: string | null,
  dueTime: string | null,
  now: Clock = new Date(),
): boolean {
  if (!dueDate) return false
  if (!dueTime) return dueDate < todayIsoDate(new Date(clockMs(now)))
  return dueInstant(dueDate, dueTime).getTime() < clockMs(now)
}

/** Minutes restantes avant l'échéance (négatif si dépassée), `null` sans date. */
export function minutesUntilDue(
  dueDate: string | null,
  dueTime: string | null,
  now: Clock = new Date(),
): number | null {
  if (!dueDate) return null
  return Math.round((dueInstant(dueDate, dueTime).getTime() - clockMs(now)) / 60_000)
}

/**
 * Ordre chronologique des échéances : sans date en dernier ; le même jour, les heures
 * précèdent la journée entière.
 */
export function compareDue(
  a: { dueDate: string | null; dueTime: string | null },
  b: { dueDate: string | null; dueTime: string | null },
): number {
  if (a.dueDate === b.dueDate && a.dueTime === b.dueTime) return 0
  if (!a.dueDate) return 1
  if (!b.dueDate) return -1
  if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1
  if (!a.dueTime) return 1
  if (!b.dueTime) return -1
  return a.dueTime < b.dueTime ? -1 : 1
}

/** Libellé court d'une échéance : « 02/12/2026 à 12:00 » ou « 02/12/2026 ». */
export function formatDue(dueDate: string | null, dueTime: string | null): string {
  if (!dueDate) return '—'
  return dueTime ? `${formatIsoDateFr(dueDate)} à ${dueTime}` : formatIsoDateFr(dueDate)
}
