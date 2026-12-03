import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { useSettingsStore } from '../stores/settings'
import { createFakeTaskApi } from '../test/fake-api'
import { getResolvedTheme } from './theme'

describe('renderer lib & settings store', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('résout le thème courant et met à jour le store settings', async () => {
    Object.defineProperty(window, 'matchMedia', {
      value: () => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
      configurable: true,
    })

    expect(['dark', 'light']).toContain(getResolvedTheme())

    const { api } = createFakeTaskApi()
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    await useSettingsStore.getState().update({ theme: 'dark' })
    expect(useSettingsStore.getState().settings.theme).toBe('dark')
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS }, ready: true })
  })
})
