import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from './settings'
import { settingsFileSchema, settingsPatchSchema } from './settings-schema'

describe('settingsFileSchema', () => {
  it('retombe sur les valeurs par défaut si un champ est invalide ou absent', () => {
    expect(settingsFileSchema.parse({ theme: 'invalid', contentProtection: 'yes' })).toEqual(
      DEFAULT_SETTINGS,
    )
  })
})

describe('settingsPatchSchema', () => {
  it('accepte un patch valide et rejette les clés inconnues ou valeurs hors contrat', () => {
    expect(settingsPatchSchema.parse({ theme: 'dark' })).toEqual({ theme: 'dark' })
    expect(settingsPatchSchema.safeParse({ theme: 'neon' }).success).toBe(false)
    expect(settingsPatchSchema.safeParse({ theme: 'dark', admin: true }).success).toBe(false)
  })
})
