import {
  createWriteStream,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
  type WriteStream,
} from 'node:fs'
import { join } from 'node:path'
import { format } from 'node:util'
import type { LogEntry, LogLevel } from '@shared/ipc'
import { redact } from './redact'

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }
const MAX_LOG_BYTES = 1_000_000
const MAX_MEMORY_LOGS = 250
const LOG_NAME = 'task.log'
const LOG_BACKUP_NAME = 'task.1.log'

let stream: WriteStream | null = null
let minLevel: LogLevel = 'info'
let homeDir: string | undefined
let logDirectory: string | undefined
let nextLogId = 1
const recentLogs: LogEntry[] = []

export interface FileLoggingOptions {
  homeDir?: string
  debug?: boolean
}

/** Journal local (dossier de données de l'app), rotation simple à 1 Mo. Rien n'est envoyé en ligne. */
export function initFileLogging(directory: string, options: FileLoggingOptions = {}): void {
  homeDir = options.homeDir
  logDirectory = directory
  minLevel = options.debug ? 'debug' : 'info'
  mkdirSync(directory, { recursive: true })
  const file = join(directory, LOG_NAME)
  try {
    if (statSync(file).size > MAX_LOG_BYTES) renameSync(file, join(directory, LOG_BACKUP_NAME))
  } catch {
    // Pas encore de journal : rien à faire.
  }
  stream = createWriteStream(file, { flags: 'a', mode: 0o600 })
}

function write(level: LogLevel, args: unknown[]): void {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[minLevel]) return
  const timestamp = new Date().toISOString()
  const message = redact(format(...args), { homeDir })
  const line = `${timestamp} [${level}] ${message}`
  recentLogs.push({ id: nextLogId++, timestamp, level, message })
  if (recentLogs.length > MAX_MEMORY_LOGS) recentLogs.shift()
  if (level === 'warn' || level === 'error') console.error(line)
  else console.log(line)
  stream?.write(`${line}\n`)
}

export function getRecentLogs(): LogEntry[] {
  return [...recentLogs]
}

export const logger = {
  debug: (...args: unknown[]): void => write('debug', args),
  info: (...args: unknown[]): void => write('info', args),
  warn: (...args: unknown[]): void => write('warn', args),
  error: (...args: unknown[]): void => write('error', args),
}

export async function clearLogs(): Promise<void> {
  recentLogs.length = 0
  const directory = logDirectory
  if (!directory) return
  const current = stream
  stream = null
  await new Promise<void>((resolve) => {
    if (current) current.end(resolve)
    else resolve()
  })
  for (const name of [LOG_NAME, LOG_BACKUP_NAME]) rmSync(join(directory, name), { force: true })
  stream = createWriteStream(join(directory, LOG_NAME), { flags: 'a', mode: 0o600 })
}
