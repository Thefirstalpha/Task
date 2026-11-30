import { describe, expect, it } from 'vitest'
import { createRateLimiter } from './rate-limit'

describe('createRateLimiter', () => {
  it('accepte jusqu’à la limite puis refuse jusqu’à la fin de la fenêtre', () => {
    let time = 0
    const allow = createRateLimiter(3, 60_000, () => time)
    expect([allow(), allow(), allow(), allow()]).toEqual([true, true, true, false])
    time = 59_999
    expect(allow()).toBe(false)
    time = 60_000
    expect(allow()).toBe(true)
  })
})
