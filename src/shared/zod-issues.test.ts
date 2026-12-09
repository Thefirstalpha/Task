import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { describeZodIssues } from './zod-issues'

describe('describeZodIssues', () => {
  it('liste chemins et codes sans les valeurs reçues', () => {
    const result = z
      .object({ title: z.string(), items: z.array(z.number()) })
      .safeParse({ title: 42, items: ['secret'] })
    expect(result.success).toBe(false)
    if (result.success) return
    const text = describeZodIssues(result.error)
    expect(text).toBe('title : invalid_type ; items.0 : invalid_type')
    expect(text).not.toContain('secret')
  })

  it('signale la racine et tronque au-delà du maximum', () => {
    const root = z.string().safeParse(1)
    if (!root.success) expect(describeZodIssues(root.error)).toBe('(racine) : invalid_type')
    const many = z.array(z.string()).safeParse([1, 2, 3])
    if (!many.success) expect(describeZodIssues(many.error, 2)).toMatch(/\+1 autre\(s\)$/)
  })
})
