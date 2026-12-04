import { afterEach, describe, expect, it } from 'vitest'
import { navigate, useAppLocation } from './hash-location'

describe('navigation par hash', () => {
  afterEach(() => {
    history.replaceState(null, '', '/')
  })

  it('vide la query quand la cible n’en a pas', () => {
    navigate('/planning?taskId=abc')
    expect(location.hash).toBe('#/planning')
    expect(location.search).toBe('?taskId=abc')

    navigate('/planning')
    expect(location.hash).toBe('#/planning')
    expect(location.search).toBe('')
  })

  it('conserve le générateur de liens `#/chemin`', () => {
    expect(useAppLocation.hrefs('/notes')).toBe('#/notes')
  })
})
