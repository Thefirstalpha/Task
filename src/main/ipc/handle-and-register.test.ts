import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

const registeredHandlers = new Map<string, (event: unknown, payload: unknown) => Promise<unknown>>()

vi.mock('electron', () => ({
  app: {
    getName: () => 'Task',
    getVersion: () => '1.9.0',
    isPackaged: false,
  },
  shell: {
    openExternal: vi.fn(() => Promise.resolve(undefined)),
  },
  ipcMain: {
    handle: vi.fn((channel: string, fn: (event: unknown, payload: unknown) => Promise<unknown>) => {
      registeredHandlers.set(channel, fn)
    }),
  },
}))

import { IPC_CHANNELS } from '@shared/ipc'
import { createHandleFactory, IpcError } from './handle'
import { registerIpcHandlers } from './register'

describe('IPC handle factory & registerIpcHandlers', () => {
  it('rejette les émetteurs non autorisés, les entrées invalides et masque les erreurs internes', async () => {
    registeredHandlers.clear()
    const handle = createHandleFactory((url) => url.startsWith('app://task/'))
    handle('test:chan', z.strictObject({ n: z.number() }), ({ n }) => {
      if (n < 0) throw new Error('boom')
      return n * 2
    })

    const fn = registeredHandlers.get('test:chan')
    expect(fn).toBeDefined()

    await expect(fn!({ senderFrame: { url: 'https://evil.test' } }, { n: 1 })).rejects.toThrow(
      new IpcError('FORBIDDEN'),
    )
    await expect(fn!({ senderFrame: { url: 'app://task/' } }, { n: 'bad' })).rejects.toThrow(
      new IpcError('INVALID_INPUT'),
    )
    await expect(fn!({ senderFrame: { url: 'app://task/' } }, { n: -1 })).rejects.toThrow(
      new IpcError('INTERNAL_ERROR'),
    )
    await expect(fn!({ senderFrame: { url: 'app://task/' } }, { n: 21 })).resolves.toBe(42)
  })

  it('enregistre tous les canaux principaux dans registerIpcHandlers', async () => {
    registeredHandlers.clear()
    registerIpcHandlers({
      isTrustedSender: (url) => url.startsWith('app://task/'),
      settings: { get: () => ({}), update: vi.fn() } as never,
      vault: { status: () => ({ state: 'ready' }), workspace: vi.fn() } as never,
      ingestion: {} as never,
      ai: { getConfig: () => ({ enabled: false }) } as never,
    })

    expect(registeredHandlers.has(IPC_CHANNELS.appGetInfo)).toBe(true)
    expect(registeredHandlers.has(IPC_CHANNELS.remindersSharingStatus)).toBe(true)
    expect(registeredHandlers.has(IPC_CHANNELS.aiReformatNote)).toBe(true)

    const info = await registeredHandlers.get(IPC_CHANNELS.appGetInfo)!(
      { senderFrame: { url: 'app://task/' } },
      undefined,
    )
    expect(info).toMatchObject({ name: 'Task', version: '1.9.0' })
  })
})
