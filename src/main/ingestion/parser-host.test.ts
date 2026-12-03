import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => {
  const createEmitter = () => {
    const map = new Map<string, Array<(...args: unknown[]) => void>>()
    return {
      on: (ev: string, fn: (...args: unknown[]) => void) => {
        const list = map.get(ev) ?? []
        list.push(fn)
        map.set(ev, list)
      },
      once: (ev: string, fn: (...args: unknown[]) => void) => {
        const wrapper = (...args: unknown[]) => {
          map.set(
            ev,
            (map.get(ev) ?? []).filter((f) => f !== wrapper),
          )
          fn(...args)
        }
        const list = map.get(ev) ?? []
        list.push(wrapper)
        map.set(ev, list)
      },
      emit: (ev: string, ...args: unknown[]) => {
        for (const fn of [...(map.get(ev) ?? [])]) fn(...args)
      },
    }
  }

  let currentPort1: ReturnType<typeof createEmitter> & {
    start: ReturnType<typeof vi.fn>
    close: ReturnType<typeof vi.fn>
    postMessage: ReturnType<typeof vi.fn>
  }
  let currentChild: ReturnType<typeof createEmitter> & {
    postMessage: ReturnType<typeof vi.fn>
    kill: ReturnType<typeof vi.fn>
  }

  const fork = vi.fn(() => {
    const e = createEmitter()
    currentChild = Object.assign(e, {
      postMessage: vi.fn(),
      kill: vi.fn(() => {
        e.emit('exit', 0)
      }),
    })
    return currentChild
  })

  class FakeMessageChannelMain {
    port1: typeof currentPort1
    port2 = {}
    constructor() {
      const e = createEmitter()
      this.port1 = Object.assign(e, {
        start: vi.fn(),
        close: vi.fn(),
        postMessage: vi.fn(),
      })
      currentPort1 = this.port1
    }
  }

  return {
    fork,
    FakeMessageChannelMain,
    getPort1: () => currentPort1,
    getChild: () => currentChild,
  }
})

vi.mock('electron', () => ({
  utilityProcess: { fork: state.fork },
  MessageChannelMain: state.FakeMessageChannelMain,
}))

import { IngestionParserHost, ParserParseError } from './parser-host'

describe('IngestionParserHost', () => {
  it('résout un parse réussi, rejette une erreur RPC, gère exit et stop', async () => {
    const host = new IngestionParserHost()

    const p1 = host.parse({ kind: 'file', filePath: 'a.eml' } as never)
    const port1 = state.getPort1()
    const req1 = port1.postMessage.mock.calls[0]![0] as { id: number }
    port1.emit('message', {
      data: { id: req1.id, ok: true, result: { title: 'Test', bodyMarkdown: 'Body' } },
    })
    expect(await p1).toEqual({ title: 'Test', bodyMarkdown: 'Body' })

    const p2 = host.parse({ kind: 'file', filePath: 'bad.eml' } as never)
    const req2 = port1.postMessage.mock.calls[1]![0] as { id: number }
    port1.emit('message', {
      data: { id: req2.id, ok: false, reason: 'parse-failed', message: 'Corrompu' },
    })
    await expect(p2).rejects.toBeInstanceOf(ParserParseError)

    const p3 = host.parse({ kind: 'file', filePath: 'crash.eml' } as never)
    state.getChild().emit('exit', 1)
    await expect(p3).rejects.toThrow(/processus/i)

    // Redémarre puis stop()
    const p4 = host.parse({ kind: 'file', filePath: 'd.eml' } as never)
    const req4 = state.getPort1().postMessage.mock.calls[0]![0] as { id: number }
    state.getPort1().emit('message', {
      data: { id: req4.id, ok: true, result: { title: 'D', bodyMarkdown: '' } },
    })
    await p4
    await host.stop()
  })
})
