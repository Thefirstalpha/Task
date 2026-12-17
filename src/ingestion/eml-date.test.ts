import { describe, expect, it } from 'vitest'
import { todayIsoDate } from '@shared/dates'
import { parseEmailDateToIso } from './eml'

describe('parseEmailDateToIso', () => {
  it('conserve une date ISO calendaire telle quelle', () => {
    expect(parseEmailDateToIso('2026-12-03')).toBe('2026-12-03')
  })

  it('date un e-mail selon le jour local de l’utilisateur, pas selon UTC', () => {
    // 00 h 30 heure locale : en UTC, c'est encore la veille dans tout fuseau à l'est de Greenwich.
    const justAfterMidnight = new Date(2026, 11, 3, 0, 30)
    expect(parseEmailDateToIso(justAfterMidnight.toUTCString())).toBe('2026-12-03')

    // 23 h 30 heure locale : en UTC, c'est déjà le lendemain dans tout fuseau à l'ouest.
    const justBeforeMidnight = new Date(2026, 11, 3, 23, 30)
    expect(parseEmailDateToIso(justBeforeMidnight.toUTCString())).toBe('2026-12-03')
  })

  it('retombe sur la date du jour si l’en-tête est absent ou illisible', () => {
    expect(parseEmailDateToIso(undefined)).toBe(todayIsoDate())
    expect(parseEmailDateToIso('pas une date')).toBe(todayIsoDate())
  })
})
