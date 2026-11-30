import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { loadSettingsFile, saveSettingsFile } from './settings-file'

describe('settings-file', () => {
  let directory: string
  let file: string

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-settings-'))
    file = join(directory, 'settings.json')
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  it('retourne les valeurs par défaut si le fichier est absent', async () => {
    await expect(loadSettingsFile(file)).resolves.toEqual({
      settings: DEFAULT_SETTINGS,
      status: 'missing',
    })
  })

  it('enregistre puis relit les préférences', async () => {
    const next = { ...DEFAULT_SETTINGS, theme: 'dark' as const, contentProtection: true }
    await saveSettingsFile(file, next)
    await expect(loadSettingsFile(file)).resolves.toEqual({ settings: next, status: 'loaded' })
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(next)
  })

  it('met de côté un fichier corrompu sans l’écraser silencieusement', async () => {
    await writeFile(file, '{ corrompu', 'utf8')
    const result = await loadSettingsFile(file)
    expect(result).toEqual({ settings: DEFAULT_SETTINGS, status: 'recovered' })
    const entries = await readdir(directory)
    expect(entries.some((name) => name.startsWith('settings.json.corrupt-'))).toBe(true)
  })
})
