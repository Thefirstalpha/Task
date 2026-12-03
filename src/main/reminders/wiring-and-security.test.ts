import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const showMock = vi.fn()
const onClickMock = vi.fn()

vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: () => [
      {
        isMinimized: () => true,
        restore: vi.fn(),
        show: vi.fn(),
        focus: vi.fn(),
        webContents: { send: vi.fn() },
      },
    ],
  },
  Notification: class {
    static isSupported() {
      return true
    }
    on(_ev: string, cb: () => void) {
      onClickMock(cb)
    }
    show() {
      showMock()
    }
  },
  app: {
    on: vi.fn(),
  },
  shell: {
    openExternal: vi.fn(),
  },
}))

import { writeFileAtomic } from '../fs/atomic-write'
import { outboundFetch } from '../net/outbound-fetch'
import { hardenSession, hardenWebContents } from '../security/hardening'
import { openTaskWindow, startTaskReminders } from './wiring'

describe('Reminders wiring, security hardening, outboundFetch & atomicWrite', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'task-misc-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('écrit un fichier atomiquement', async () => {
    const file = join(dir, 'sub', 'data.json')
    await writeFileAtomic(file, '{"ok":true}')
    expect(await readFile(file, 'utf8')).toBe('{"ok":true}')
  })

  it('expose outboundFetch, hardenSession et hardenWebContents', () => {
    expect(typeof outboundFetch).toBe('function')
    expect(typeof hardenSession).toBe('function')
    expect(typeof hardenWebContents).toBe('function')
  })

  it('démarre le planificateur de rappels et ouvre la fenêtre sur clic', () => {
    const scheduler = startTaskReminders({
      vault: {
        status: () => ({ state: 'ready', encrypted: true, backend: 'dpapi' }),
        workspace: vi.fn(() => Promise.resolve({ ok: true, value: [] })),
      } as never,
      ai: { planReminders: vi.fn(() => Promise.resolve([])) },
      settings: { get: () => ({ taskReminders: false }) as never },
      openTask: vi.fn(),
    })
    scheduler.stop()
    openTaskWindow('t1', 'task:reminders:open-task')
  })
})
