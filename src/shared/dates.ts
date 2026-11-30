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
