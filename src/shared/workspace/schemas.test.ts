import { describe, expect, it } from 'vitest'
import { WORKSPACE_INPUTS } from './schemas'

describe('WORKSPACE_INPUTS schemas', () => {
  it('valide les schémas principaux et rejette les champs inconnus', () => {
    expect(WORKSPACE_INPUTS.projectsList.safeParse({ includeArchived: true }).success).toBe(true)
    expect(WORKSPACE_INPUTS.projectsList.safeParse({ unknown: 1 }).success).toBe(false)
    expect(WORKSPACE_INPUTS.aiUsagePurge.safeParse({ keepMonths: 6 }).success).toBe(true)
    expect(WORKSPACE_INPUTS.aiUsagePurge.safeParse({ keepMonths: null }).success).toBe(true)
    expect(WORKSPACE_INPUTS.aiUsagePurge.safeParse({ keepMonths: 0 }).success).toBe(false)
  })
})
