import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { installGlobalErrorHandlers, reportError, toErrorReport } from '../lib/error-reporting'
import { createFakeTaskApi } from '../test/fake-api'
import { initSettings, useSettingsStore } from './settings'

describe('settings store & error-reporting', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('initialise les préférences et gère les erreurs de mise à jour', async () => {
    await Promise.resolve()
    const listeners = new Set<(s: typeof DEFAULT_SETTINGS) => void>()
    const update = vi.fn(async () => {
      await Promise.resolve()
      throw new Error('save failed')
    })

    const { api } = createFakeTaskApi({
      settings: {
        get: () => Promise.resolve({ ...DEFAULT_SETTINGS, theme: 'dark' }),
        update,
        onChange: (cb) => {
          listeners.add(cb)
          return () => {
            listeners.delete(cb)
          }
        },
      },
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    await initSettings()
    expect(useSettingsStore.getState().ready).toBe(true)
    expect(useSettingsStore.getState().settings.theme).toBe('dark')

    for (const cb of listeners) cb({ ...DEFAULT_SETTINGS, theme: 'light' })
    expect(useSettingsStore.getState().settings.theme).toBe('light')

    vi.spyOn(console, 'error').mockImplementation(() => {})
    await useSettingsStore.getState().update({ theme: 'dark' })
    expect(useSettingsStore.getState().settings.theme).toBe('light')
  })

  it('construit des rapports d’erreur bornés et installe les handlers globaux', () => {
    const err = new Error('boom')
    const r1 = toErrorReport('render', err, 'at App')
    expect(r1.message).toBe('Error: boom')
    expect(r1.componentStack).toBe('at App')

    const r2 = toErrorReport('window', 'simple string')
    expect(r2.message).toBe('simple string')

    const r3 = toErrorReport('promise', { weird: 1 })
    expect(r3.message).toBe('Valeur non-Error levée')

    const reportErrorSpy = vi.fn(async () => {})
    const { api } = createFakeTaskApi({
      app: {
        ...createFakeTaskApi().api.app,
        reportError: reportErrorSpy,
      },
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    reportError('window', new Error('test err'))
    expect(reportErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'window', message: 'Error: test err' }),
    )

    installGlobalErrorHandlers()
    window.dispatchEvent(new ErrorEvent('error', { message: 'global err' }))
    expect(reportErrorSpy).toHaveBeenCalledTimes(2)
  })
})
