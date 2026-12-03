import { describe, expect, it } from 'vitest'
import { parseMsgBytes } from './msg'
import { parsePdfBytes } from './pdf'

describe('MSG & PDF parsers', () => {
  it('rejette proprement un buffer MSG invalide', () => {
    expect(() => parseMsgBytes(Buffer.from('not-a-msg'), 'bad.msg')).toThrow()
  })

  it('rejette ou retourne vide sur un buffer PDF invalide', async () => {
    await expect(parsePdfBytes(Buffer.from('not-a-pdf'))).rejects.toThrow()
  })
})
