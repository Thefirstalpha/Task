import { describe, expect, it } from 'vitest'
import { formatIsoDateFr, isValidIsoDate, todayIsoDate } from './dates'

describe('dates', () => {
  it('valide uniquement les vraies dates calendaires AAAA-MM-JJ', () => {
    expect(isValidIsoDate('2026-11-25')).toBe(true)
    expect(isValidIsoDate('2026-02-29')).toBe(false)
    expect(isValidIsoDate('25/11/2026')).toBe(false)
  })

  it('formate une date ISO en français', () => {
    expect(todayIsoDate(new Date(2026, 10, 25))).toBe('2026-11-25')
    expect(formatIsoDateFr('2026-11-25')).toContain('2026')
  })
})
