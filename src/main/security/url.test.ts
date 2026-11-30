import { describe, expect, it } from 'vitest'
import { isAllowedExternalUrl, matchesOrigin } from './url'

describe('matchesOrigin', () => {
  it('accepte l’origine app://task et rejette les autres', () => {
    expect(
      matchesOrigin('app://task/index.html#/settings', { protocol: 'app:', host: 'task' }),
    ).toBe(true)
    expect(matchesOrigin('app://autre/index.html', { protocol: 'app:', host: 'task' })).toBe(false)
    expect(matchesOrigin('https://example.com', { protocol: 'app:', host: 'task' })).toBe(false)
    expect(matchesOrigin('pas-une-url', { protocol: 'app:', host: 'task' })).toBe(false)
  })
})

describe('isAllowedExternalUrl', () => {
  it('autorise uniquement HTTPS sur un hôte en liste blanche', () => {
    expect(isAllowedExternalUrl('https://docs.example.com/a', ['example.com'])).toBe(true)
    expect(isAllowedExternalUrl('http://example.com/a', ['example.com'])).toBe(false)
    expect(isAllowedExternalUrl('https://user@example.com/', ['example.com'])).toBe(false)
    expect(isAllowedExternalUrl('https://evil.com/', ['example.com'])).toBe(false)
    expect(isAllowedExternalUrl('https://example.com/', [])).toBe(false)
  })
})
