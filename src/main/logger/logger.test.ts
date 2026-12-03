import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearLogs, getRecentLogs, initFileLogging, logger } from './index'

describe('main logger', () => {
  let dir = ''
  afterEach(() => {
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
      dir = ''
    }
    vi.restoreAllMocks()
  })

  it('initialise le fichier de log, écrit debug/info/warn/error, lit et purge', async () => {
    dir = mkdtempSync(join(tmpdir(), 'task-log-'))
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})

    initFileLogging(dir, { debug: true })
    logger.debug('Debug test')
    logger.info('Info test')
    logger.warn('Warn test')
    logger.error('Error test', new Error('boom'))
    await new Promise((r) => setTimeout(r, 40))

    const recent = getRecentLogs()
    expect(recent.some((e) => e.message.includes('Info test'))).toBe(true)
    expect(recent.some((e) => e.message.includes('Error test'))).toBe(true)
    expect(readFileSync(join(dir, 'task.log'), 'utf8')).toContain('Info test')

    await clearLogs()
    expect(getRecentLogs()).toEqual([])
    await new Promise((r) => setTimeout(r, 40))
  })
})
