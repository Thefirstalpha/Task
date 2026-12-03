import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsStore } from './settings-store'

describe('SettingsStore', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'task-setstore-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('ouvre, met à jour, notifie les abonnés et persiste les préférences', async () => {
    const file = join(dir, 'settings.json')
    const store = await SettingsStore.open(file)
    expect(store.get().theme).toBe('system')

    const listener = vi.fn()
    const unsubscribe = store.onChange(listener)

    const updated = await store.update({ theme: 'dark', taskReminders: true })
    expect(updated.theme).toBe('dark')
    expect(updated.taskReminders).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    await store.update({ theme: 'light' })
    expect(listener).toHaveBeenCalledTimes(1)

    const reopened = await SettingsStore.open(file)
    expect(reopened.get().theme).toBe('light')
    expect(reopened.get().taskReminders).toBe(true)
  })
})
