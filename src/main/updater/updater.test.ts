import { afterEach, describe, expect, it, vi } from 'vitest'

const appMock = vi.hoisted(() => ({
  isPackaged: true,
  getVersion: vi.fn(() => '1.9.0'),
}))

const sendMock = vi.hoisted(() => vi.fn())
const windowMock = vi.hoisted(() => ({
  isDestroyed: () => false,
  webContents: { send: sendMock },
}))

const autoUpdaterMock = vi.hoisted(() => {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>()
  return {
    autoDownload: true,
    autoInstallOnAppQuit: false,
    logger: null,
    on: (ev: string, fn: (...args: unknown[]) => void) => {
      const list = listeners.get(ev) ?? []
      list.push(fn)
      listeners.set(ev, list)
    },
    emit: (ev: string, ...args: unknown[]) => {
      for (const fn of listeners.get(ev) ?? []) fn(...args)
    },
    checkForUpdates: vi.fn(() => Promise.resolve({})),
    downloadUpdate: vi.fn(() => Promise.resolve([])),
    quitAndInstall: vi.fn(),
  }
})

vi.mock('electron', () => ({
  app: appMock,
  BrowserWindow: { getAllWindows: vi.fn(() => [windowMock]) },
}))

vi.mock('electron-updater', () => ({
  autoUpdater: autoUpdaterMock,
}))

import {
  initAutoUpdater,
  installDownloadedUpdate,
  startUpdateDownload,
  triggerUpdateCheck,
} from './auto-updater'
import { checkForUpdates, compareSemver, parseLatestRelease } from './update-checker'

describe('update-checker', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('compareSemver et parseLatestRelease gèrent les versions et releases', () => {
    expect(compareSemver('1.10.0', '1.9.0')).toBe(1)
    expect(compareSemver('1.9.0', '1.9.0')).toBe(0)
    expect(compareSemver('1.8.0', '1.9.0')).toBe(-1)
    expect(compareSemver('invalid', '1.9.0')).toBe(0)

    expect(parseLatestRelease(null, '1.9.0')).toEqual({
      status: 'error',
      message: 'Réponse de release invalide.',
    })
    expect(parseLatestRelease({ draft: true }, '1.9.0')).toEqual({
      status: 'up-to-date',
      currentVersion: '1.9.0',
    })
    expect(parseLatestRelease({ tag_name: 'bad-tag' }, '1.9.0')).toEqual({
      status: 'error',
      message: 'Tag de release invalide.',
    })
    expect(parseLatestRelease({ tag_name: 'v1.9.0' }, '1.9.0')).toEqual({
      status: 'up-to-date',
      currentVersion: '1.9.0',
    })

    const avail = parseLatestRelease(
      {
        tag_name: 'v2.0.0',
        html_url: 'https://github.com/org/repo/releases/tag/v2.0.0',
        assets: [
          {
            name: 'Task-portable.exe',
            browser_download_url:
              'https://github.com/org/repo/releases/download/v2.0.0/Task-portable.exe',
          },
          {
            name: 'Task-Setup-2.0.0.exe',
            browser_download_url:
              'https://github.com/org/repo/releases/download/v2.0.0/Task-Setup-2.0.0.exe',
          },
        ],
      },
      '1.9.0',
    )
    expect(avail).toMatchObject({
      status: 'available',
      latestVersion: '2.0.0',
      assetName: 'Task-Setup-2.0.0.exe',
    })
  })

  it('checkForUpdates gère dev, 404, erreur HTTP et succès JSON', async () => {
    expect(await checkForUpdates({ currentVersion: '1.9.0', packaged: false })).toEqual({
      status: 'dev',
      currentVersion: '1.9.0',
    })

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ status: 404, ok: false })),
    )
    expect(await checkForUpdates({ currentVersion: '1.9.0', packaged: true })).toEqual({
      status: 'up-to-date',
      currentVersion: '1.9.0',
    })

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ status: 500, ok: false })),
    )
    expect(await checkForUpdates({ currentVersion: '1.9.0', packaged: true })).toEqual({
      status: 'error',
      message: 'HTTP 500',
    })

    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ tag_name: 'v1.9.0' }),
        }),
      ),
    )
    expect(await checkForUpdates({ currentVersion: '1.9.0', packaged: true })).toEqual({
      status: 'up-to-date',
      currentVersion: '1.9.0',
    })

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        await Promise.resolve()
        throw new Error('network down')
      }),
    )
    expect(await checkForUpdates({ currentVersion: '1.9.0', packaged: true })).toEqual({
      status: 'error',
      message: 'network down',
    })
  })
})

describe('auto-updater', () => {
  it('gère le cycle checking -> available -> downloading -> downloaded -> install', async () => {
    initAutoUpdater()
    // Idempotent second call
    initAutoUpdater()

    autoUpdaterMock.emit('checking-for-update')
    expect(sendMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'checking' }),
    )

    autoUpdaterMock.emit('update-not-available')
    expect(sendMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'up-to-date' }),
    )

    expect(startUpdateDownload()).toBe(false)
    expect(installDownloadedUpdate()).toBe(false)

    autoUpdaterMock.emit('update-available', { version: '2.0.0' })
    expect(await triggerUpdateCheck()).toMatchObject({
      status: 'available',
      latestVersion: '2.0.0',
    })

    expect(startUpdateDownload()).toBe(true)
    autoUpdaterMock.emit('download-progress', { percent: 42.4 })
    expect(sendMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'downloading', percent: 42 }),
    )

    autoUpdaterMock.emit('update-downloaded', { version: '2.0.0' })
    expect(installDownloadedUpdate()).toBe(true)
    expect(autoUpdaterMock.quitAndInstall).toHaveBeenCalled()

    autoUpdaterMock.emit('error', new Error('update failed'))
    expect(sendMock).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'error', message: 'update failed' }),
    )

    autoUpdaterMock.checkForUpdates.mockRejectedValueOnce(new Error('check boom'))
    const res = await triggerUpdateCheck(true)
    expect(res).toMatchObject({ status: 'error', message: 'check boom' })
  })
})
