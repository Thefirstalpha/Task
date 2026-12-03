import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const shellMock = vi.hoisted(() => ({ openExternal: vi.fn(async () => {}) }))
const screenMock = vi.hoisted(() => ({
  getAllDisplays: vi.fn(() => [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }]),
}))

vi.mock('electron', () => ({
  shell: shellMock,
  screen: screenMock,
}))

import { writeFileAtomic } from '../fs/atomic-write'
import { readInitialBounds, trackWindowState } from '../window-state/track'
import { hardenSession, hardenWebContents } from './hardening'

describe('security hardening, atomic-write & window-state track', () => {
  const dirs: string[] = []
  afterEach(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true })
    dirs.length = 0
    vi.clearAllMocks()
    vi.useRealTimers()
  })

  it('durcit la session et les WebContents', () => {
    let reqHandler: ((c: unknown, p: string, cb: (ok: boolean) => void) => void) | undefined
    let checkHandler: ((c: unknown, p: string) => boolean) | undefined
    let devHandler: (() => boolean) | undefined
    const sessionEmitter = new EventEmitter()
    const session = Object.assign(sessionEmitter, {
      setPermissionRequestHandler: (fn: typeof reqHandler) => {
        reqHandler = fn
      },
      setPermissionCheckHandler: (fn: typeof checkHandler) => {
        checkHandler = fn
      },
      setDevicePermissionHandler: (fn: typeof devHandler) => {
        devHandler = fn
      },
      setSpellCheckerEnabled: vi.fn(),
    })

    hardenSession(session as never)
    const cb = vi.fn()
    reqHandler?.({}, 'clipboard-sanitized-write', cb)
    expect(cb).toHaveBeenCalledWith(true)
    reqHandler?.({}, 'geolocation', cb)
    expect(cb).toHaveBeenCalledWith(false)
    expect(checkHandler?.({}, 'clipboard-sanitized-write')).toBe(true)
    expect(devHandler?.()).toBe(false)
    const dlEv = { preventDefault: vi.fn() }
    sessionEmitter.emit('will-download', dlEv)
    expect(dlEv.preventDefault).toHaveBeenCalled()

    let openHandler: ((d: { url: string }) => { action: string }) | undefined
    const wc = Object.assign(new EventEmitter(), {
      setWindowOpenHandler: (fn: typeof openHandler) => {
        openHandler = fn
      },
    })
    hardenWebContents(wc as never, (u) => u.startsWith('app://'))
    const navAllowed = { preventDefault: vi.fn() }
    wc.emit('will-navigate', navAllowed, 'app://local/index.html')
    expect(navAllowed.preventDefault).not.toHaveBeenCalled()

    const navBlocked = { preventDefault: vi.fn() }
    wc.emit('will-redirect', navBlocked, 'https://evil.test')
    expect(navBlocked.preventDefault).toHaveBeenCalled()

    const webviewEv = { preventDefault: vi.fn() }
    wc.emit('will-attach-webview', webviewEv)
    expect(webviewEv.preventDefault).toHaveBeenCalled()

    expect(openHandler?.({ url: 'https://github.com/org/repo' })).toEqual({ action: 'deny' })
    expect(shellMock.openExternal).toHaveBeenCalledWith('https://github.com/org/repo')
    expect(openHandler?.({ url: 'javascript:alert(1)' })).toEqual({ action: 'deny' })
  })

  it('writeFileAtomic, readInitialBounds et trackWindowState fonctionnent', async () => {
    vi.useFakeTimers()
    const dir = mkdtempSync(join(tmpdir(), 'task-track-'))
    dirs.push(dir)

    const atomicPath = join(dir, 'data.json')
    await writeFileAtomic(atomicPath, '{"a":1}')
    expect(readFileSync(atomicPath, 'utf8')).toBe('{"a":1}')

    const statePath = join(dir, 'win.json')
    const bounds = await readInitialBounds(statePath)
    expect(bounds.width).toBeGreaterThan(0)

    const win = Object.assign(new EventEmitter(), {
      getNormalBounds: () => ({ x: 10, y: 20, width: 1000, height: 700 }),
      isMaximized: () => false,
    })
    trackWindowState(win as never, statePath)
    win.emit('resize')
    await vi.advanceTimersByTimeAsync(600)
    win.emit('close')
    expect(readFileSync(statePath, 'utf8')).toContain('"width":1000')
  })
})
