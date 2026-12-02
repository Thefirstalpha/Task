import { describe, expect, it } from 'vitest'
import {
  addDaysIso,
  compareDue,
  formatDue,
  isDuePast,
  isValidIsoTime,
  minutesUntilDue,
} from './dates'

const at = (h: number, m = 0) => new Date(2026, 11, 2, h, m)

describe('heure d’échéance', () => {
  it('valide HH:MM uniquement', () => {
    expect(isValidIsoTime('09:30')).toBe(true)
    expect(isValidIsoTime('23:59')).toBe(true)
    expect(isValidIsoTime('24:00')).toBe(false)
    expect(isValidIsoTime('9:30')).toBe(false)
    expect(isValidIsoTime('12:60')).toBe(false)
  })

  it('ajoute des jours sans décalage', () => {
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDaysIso('2026-12-02', -2)).toBe('2026-11-30')
  })

  it('passe en retard à l’heure exacte, mais une échéance sans heure reste due toute la journée', () => {
    expect(isDuePast('2026-12-02', '09:00', at(9, 1))).toBe(true)
    expect(isDuePast('2026-12-02', '09:00', at(8, 59))).toBe(false)
    expect(isDuePast('2026-12-02', null, at(23, 0))).toBe(false)
    expect(isDuePast('2026-12-01', null, at(0, 1))).toBe(true)
    expect(isDuePast(null, null, at(12))).toBe(false)
  })

  it('compte les minutes restantes', () => {
    expect(minutesUntilDue('2026-12-02', '12:00', at(11, 0))).toBe(60)
    expect(minutesUntilDue('2026-12-02', '12:00', at(12, 30))).toBe(-30)
    expect(minutesUntilDue(null, null, at(12))).toBeNull()
  })

  it('trie les échéances : heures avant journée entière, sans date en dernier', () => {
    const items = [
      { dueDate: null, dueTime: null },
      { dueDate: '2026-12-02', dueTime: null },
      { dueDate: '2026-12-02', dueTime: '12:00' },
      { dueDate: '2026-12-02', dueTime: '09:00' },
      { dueDate: '2026-12-01', dueTime: null },
    ]
    const sorted = [...items].sort(compareDue)
    expect(sorted.map((i) => `${i.dueDate ?? '-'} ${i.dueTime ?? '-'}`)).toEqual([
      '2026-12-01 -',
      '2026-12-02 09:00',
      '2026-12-02 12:00',
      '2026-12-02 -',
      '- -',
    ])
  })

  it('formate une échéance avec ou sans heure', () => {
    expect(formatDue('2026-12-02', '12:00')).toContain('à 12:00')
    expect(formatDue('2026-12-02', null)).not.toContain('à')
    expect(formatDue(null, null)).toBe('—')
  })
})
