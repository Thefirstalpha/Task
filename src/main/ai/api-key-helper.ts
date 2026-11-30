import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import type { DetectedClaudeHelper } from '@shared/ai/model'

const HELPER_TIMEOUT_MS = 10_000
const HELPER_MAX_OUTPUT = 64 * 1024
const MAX_SETTINGS_BYTES = 1024 * 1024

export class ApiKeyHelperError extends Error {
  constructor(readonly kind: 'empty-command' | 'failed' | 'timeout' | 'empty-output') {
    super(kind)
    this.name = 'ApiKeyHelperError'
  }
}

/**
 * Extrait `apiKeyHelper` (et l'éventuelle URL de base) d'un `settings.json` Claude Code.
 * Retourne `null` si le champ est absent ou si le JSON est illisible.
 */
export function extractClaudeHelper(json: string): { command: string; baseUrl: string } | null {
  try {
    const parsed: unknown = JSON.parse(json)
    if (typeof parsed !== 'object' || parsed === null) return null
    const record = parsed as Record<string, unknown>
    const command = typeof record.apiKeyHelper === 'string' ? record.apiKeyHelper.trim() : ''
    if (!command) return null
    const env = record.env
    const baseUrl =
      typeof env === 'object' &&
      env !== null &&
      typeof (env as Record<string, unknown>).ANTHROPIC_BASE_URL === 'string'
        ? ((env as Record<string, unknown>).ANTHROPIC_BASE_URL as string).trim()
        : ''
    return { command, baseUrl }
  } catch {
    return null
  }
}

/** Lecture explicite, sans exécution, du `settings.json` Claude de l'utilisateur. */
export async function readClaudeHelper(settingsPath: string): Promise<DetectedClaudeHelper> {
  try {
    const content = await readFile(settingsPath)
    if (content.byteLength > MAX_SETTINGS_BYTES) return { found: false, command: '', baseUrl: '' }
    const extracted = extractClaudeHelper(content.toString('utf8'))
    return extracted ? { found: true, ...extracted } : { found: false, command: '', baseUrl: '' }
  } catch {
    return { found: false, command: '', baseUrl: '' }
  }
}

export interface RunHelperOptions {
  timeoutMs?: number
  /** Interpréteur PowerShell (par défaut `powershell.exe` sous Windows, `pwsh` ailleurs). */
  shell?: string
}

/**
 * Exécute la commande `apiKeyHelper` dans PowerShell (`-NoProfile -NonInteractive`) et renvoie
 * la clé produite sur la sortie standard. La commande ne provient jamais d'un contenu externe.
 * La sortie n'est ni journalisée ni conservée.
 */
export function runApiKeyHelper(
  command: string,
  { timeoutMs = HELPER_TIMEOUT_MS, shell }: RunHelperOptions = {},
): Promise<string> {
  const trimmed = command.trim()
  if (!trimmed) return Promise.reject(new ApiKeyHelperError('empty-command'))
  const executable = shell ?? (process.platform === 'win32' ? 'powershell.exe' : 'pwsh')

  return new Promise((resolve, reject) => {
    execFile(
      executable,
      ['-NoProfile', '-NonInteractive', '-Command', trimmed],
      {
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: HELPER_MAX_OUTPUT,
        encoding: 'utf8',
      },
      (error, stdout) => {
        if (error) {
          const timedOut = 'killed' in error && error.killed === true
          reject(new ApiKeyHelperError(timedOut ? 'timeout' : 'failed'))
          return
        }
        const key = stdout.trim()
        if (!key) {
          reject(new ApiKeyHelperError('empty-output'))
          return
        }
        resolve(key)
      },
    )
  })
}
