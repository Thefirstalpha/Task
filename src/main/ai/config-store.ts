import { readFile } from 'node:fs/promises'
import {
  AI_AUTH_MODES,
  AI_HELPER_SOURCES,
  AI_PROVIDERS,
  AI_PROVIDER_DEFAULTS,
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  type AiAuthMode,
  type AiConfigPatch,
  type AiConfigView,
  type AiHelperSource,
  type AiProvider,
  type AiUpdateOutcome,
} from '@shared/ai/model'
import { writeFileAtomic } from '../fs/atomic-write'
import type { SecureStorage } from '../vault/secure-storage'
import { parseBaseUrl } from './client'

interface StoredAiConfig {
  version: 1
  enabled: boolean
  provider: AiProvider
  baseUrl: string
  model: string
  authMode: AiAuthMode
  helperSource: AiHelperSource
  /** Token chiffré (`safeStorage`), encodé en base64. */
  tokenEnc: string
  /** Commande `apiKeyHelper` chiffrée (`safeStorage`), encodée en base64. */
  helperCommandEnc: string
}

const DEFAULT_CONFIG: StoredAiConfig = {
  version: 1,
  enabled: false,
  provider: 'anthropic',
  baseUrl: DEFAULT_AI_BASE_URL,
  model: DEFAULT_AI_MODEL,
  authMode: 'token',
  helperSource: 'claude-settings',
  tokenEnc: '',
  helperCommandEnc: '',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function sanitize(raw: unknown): StoredAiConfig {
  if (!isRecord(raw)) return { ...DEFAULT_CONFIG }
  const str = (key: string, fallback: string): string => {
    const value = raw[key]
    return typeof value === 'string' ? value : fallback
  }
  const provider = AI_PROVIDERS.find((p) => p === raw.provider) ?? DEFAULT_CONFIG.provider
  const defaults = AI_PROVIDER_DEFAULTS[provider]
  const authMode = AI_AUTH_MODES.find((mode) => mode === raw.authMode) ?? DEFAULT_CONFIG.authMode
  const helperSource =
    AI_HELPER_SOURCES.find((source) => source === raw.helperSource) ?? DEFAULT_CONFIG.helperSource
  const baseUrl = str('baseUrl', defaults.baseUrl)
  return {
    version: 1,
    enabled: raw.enabled === true,
    provider,
    baseUrl: parseBaseUrl(baseUrl) ? baseUrl : defaults.baseUrl,
    model: str('model', defaults.model) || defaults.model,
    authMode,
    helperSource,
    tokenEnc: str('tokenEnc', ''),
    helperCommandEnc: str('helperCommandEnc', ''),
  }
}

/**
 * Configuration IA locale. Le token et la commande `apiKeyHelper` sont chiffrés avec `safeStorage`
 * (DPAPI sous Windows) ; seul un état « configuré » est exposé au renderer, jamais le token.
 */
export class AiConfigStore {
  private constructor(
    private readonly file: string,
    private readonly secure: SecureStorage,
    private config: StoredAiConfig,
  ) {}

  static async open(file: string, secure: SecureStorage): Promise<AiConfigStore> {
    let raw: unknown
    try {
      raw = JSON.parse(await readFile(file, 'utf8')) as unknown
    } catch {
      raw = null
    }
    return new AiConfigStore(file, secure, sanitize(raw))
  }

  private decrypt(encoded: string): string {
    if (!encoded || !this.secure.isAvailable()) return ''
    try {
      return this.secure.decrypt(Buffer.from(encoded, 'base64'))
    } catch {
      return ''
    }
  }

  private encrypt(plain: string): string {
    return plain ? this.secure.encrypt(plain).toString('base64') : ''
  }

  view(): AiConfigView {
    const { config } = this
    const tokenConfigured = config.tokenEnc !== ''
    const helperCommand = this.decrypt(config.helperCommandEnc)
    const credentialsReady = config.authMode === 'token' ? tokenConfigured : helperCommand !== ''
    return {
      enabled: config.enabled,
      provider: config.provider,
      baseUrl: config.baseUrl,
      model: config.model,
      authMode: config.authMode,
      tokenConfigured,
      helperCommand,
      helperSource: config.helperSource,
      ready:
        config.enabled &&
        credentialsReady &&
        parseBaseUrl(config.baseUrl) !== null &&
        this.secure.isAvailable(),
      secureStorageAvailable: this.secure.isAvailable(),
    }
  }

  /** Secrets déchiffrés, réservés au process main (jamais renvoyés au renderer). */
  secrets(): { token: string; helperCommand: string } {
    return {
      token: this.decrypt(this.config.tokenEnc),
      helperCommand: this.decrypt(this.config.helperCommandEnc),
    }
  }

  async update(patch: AiConfigPatch): Promise<AiUpdateOutcome> {
    const next: StoredAiConfig = { ...this.config }

    if (patch.provider !== undefined) next.provider = patch.provider
    const defaults = AI_PROVIDER_DEFAULTS[next.provider]

    if (patch.baseUrl !== undefined) {
      const trimmed = patch.baseUrl.trim() || defaults.baseUrl
      if (!parseBaseUrl(trimmed)) return { ok: false, reason: 'invalid-url' }
      next.baseUrl = trimmed
    }
    if (patch.model !== undefined) next.model = patch.model.trim() || defaults.model
    if (patch.enabled !== undefined) next.enabled = patch.enabled
    if (patch.authMode !== undefined) next.authMode = patch.authMode
    if (patch.helperSource !== undefined) next.helperSource = patch.helperSource

    const writesSecret = patch.token !== undefined || patch.helperCommand !== undefined
    if (writesSecret && !this.secure.isAvailable()) {
      return { ok: false, reason: 'secure-storage-unavailable' }
    }
    if (patch.token !== undefined) next.tokenEnc = this.encrypt(patch.token.trim())
    if (patch.helperCommand !== undefined) {
      next.helperCommandEnc = this.encrypt(patch.helperCommand.trim())
    }

    this.config = next
    await writeFileAtomic(this.file, `${JSON.stringify(next, null, 2)}\n`)
    return { ok: true, config: this.view() }
  }
}
