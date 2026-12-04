import { describe, expect, it } from 'vitest'
import {
  alignToRepeat,
  describeRepeat,
  formatLocalDateTimeFr,
  isValidLocalDateTime,
  nextOccurrence,
} from './scheduled-reminders'

describe('rappels programmés : dates-heures locales et répétitions', () => {
  it('valide le format et refuse les dates impossibles', () => {
    expect(isValidLocalDateTime('2026-12-04T15:00')).toBe(true)
    expect(isValidLocalDateTime('2026-02-31T15:00')).toBe(false)
    expect(isValidLocalDateTime('2026-12-04 15:00')).toBe(false)
    expect(isValidLocalDateTime('2026-12-04T24:00')).toBe(false)
  })

  it('ne répète pas un rappel unique', () => {
    expect(nextOccurrence('2026-12-04T15:00', 'none', null, '2026-12-04T15:00')).toBeNull()
  })

  it('reprend une série à intervalle à la première occurrence future, sans rejouer les manquées', () => {
    // Toutes les 2 h depuis 9 h ; il est 14 h 10 : la prochaine est 15 h.
    expect(nextOccurrence('2026-12-04T09:00', 'interval', 120, '2026-12-04T14:10')).toBe(
      '2026-12-04T15:00',
    )
    // Exactement à l'heure d'une occurrence : on passe à la suivante.
    expect(nextOccurrence('2026-12-04T09:00', 'interval', 120, '2026-12-04T11:00')).toBe(
      '2026-12-04T13:00',
    )
  })

  it('gère jours, jours ouvrés, semaines et date de fin', () => {
    expect(nextOccurrence('2026-12-04T09:00', 'daily', null, '2026-12-04T09:00')).toBe(
      '2026-12-05T09:00',
    )
    // 2026-12-04 est un vendredi : le jour ouvré suivant est le lundi 7.
    expect(nextOccurrence('2026-12-04T09:00', 'weekdays', null, '2026-12-04T09:00')).toBe(
      '2026-12-07T09:00',
    )
    expect(nextOccurrence('2026-12-04T09:00', 'weekly', null, '2026-12-20T08:00')).toBe(
      '2026-12-25T09:00',
    )
    expect(
      nextOccurrence('2026-12-04T09:00', 'daily', null, '2026-12-04T09:00', '2026-12-04T23:59'),
    ).toBeNull()
  })

  it('aligne un rappel « jours ouvrés » posé un week-end sur le lundi', () => {
    expect(alignToRepeat('2026-12-05T09:00', 'weekdays')).toBe('2026-12-07T09:00')
    expect(alignToRepeat('2026-12-05T09:00', 'daily')).toBe('2026-12-05T09:00')
  })

  it('décrit la répétition et la date en français', () => {
    expect(describeRepeat('interval', 120)).toBe('toutes les 2 h')
    expect(describeRepeat('interval', 60)).toBe('toutes les heures')
    expect(describeRepeat('interval', 45)).toBe('toutes les 45 min')
    expect(describeRepeat('weekdays', null)).toBe('tous les jours ouvrés')
    expect(formatLocalDateTimeFr('2026-12-04T15:00')).toBe('04/12/2026 à 15:00')
  })
})
