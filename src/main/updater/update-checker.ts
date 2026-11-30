import { GITHUB_REPO } from '@shared/app-meta'
import type { UpdateCheckResult } from '@shared/ipc'
import { logger } from '../logger'

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)$/
const REQUEST_TIMEOUT_MS = 5_000

interface GitHubAsset {
  name?: unknown
  browser_download_url?: unknown
}

interface GitHubReleasePayload {
  tag_name?: unknown
  html_url?: unknown
  draft?: unknown
  prerelease?: unknown
  assets?: unknown
}

function parseSemver(raw: string): [number, number, number] | null {
  const match = SEMVER_RE.exec(raw.trim())
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

/**
 * Compare deux versions SemVer (`a` et `b`).
 * Retourne `1` si `a > b`, `-1` si `a < b`, `0` si égales (ou invalides).
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  if (!pa || !pb) return 0
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff > 0) return 1
    if (diff < 0) return -1
  }
  return 0
}

function isSafeGitHubHttpsUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname === 'github.com'
  } catch {
    return false
  }
}

/**
 * Analyse la réponse JSON de l'API GitHub Releases (`releases/latest`)
 * et détermine si une version plus récente est disponible.
 */
export function parseLatestRelease(payload: unknown, currentVersion: string): UpdateCheckResult {
  if (!payload || typeof payload !== 'object') {
    return { status: 'error', message: 'Réponse de release invalide.' }
  }
  const data = payload as GitHubReleasePayload
  if (data.draft === true || data.prerelease === true) {
    return { status: 'up-to-date', currentVersion }
  }
  if (typeof data.tag_name !== 'string' || !parseSemver(data.tag_name)) {
    return { status: 'error', message: 'Tag de release invalide.' }
  }
  const tag = data.tag_name.trim()
  const latestVersion = tag.replace(/^v/, '')

  if (compareSemver(latestVersion, currentVersion) <= 0) {
    return { status: 'up-to-date', currentVersion }
  }

  const releaseUrl = isSafeGitHubHttpsUrl(data.html_url)
    ? data.html_url
    : `https://github.com/${GITHUB_REPO}/releases/tag/${encodeURIComponent(tag)}`

  const assets = Array.isArray(data.assets) ? (data.assets as GitHubAsset[]) : []
  const exeAssets = assets.filter(
    (a): a is { name: string; browser_download_url: string } =>
      typeof a?.name === 'string' &&
      a.name.toLowerCase().endsWith('.exe') &&
      isSafeGitHubHttpsUrl(a.browser_download_url),
  )
  // Privilégie l'installateur NSIS par rapport au portable s'il y en a plusieurs.
  const preferred =
    exeAssets.find((a) => !a.name.toLowerCase().includes('portable')) ?? exeAssets[0] ?? null

  return {
    status: 'available',
    currentVersion,
    latestVersion,
    tag,
    releaseUrl,
    assetUrl: preferred?.browser_download_url ?? null,
    assetName: preferred?.name ?? null,
  }
}

export async function checkForUpdates(options: {
  currentVersion: string
  packaged: boolean
  force?: boolean
}): Promise<UpdateCheckResult> {
  const { currentVersion, packaged, force = false } = options
  if (!packaged && !force) {
    return { status: 'dev', currentVersion }
  }

  const url = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`
  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Task/${currentVersion}`,
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (response.status === 404) {
      return { status: 'up-to-date', currentVersion }
    }
    if (!response.ok) {
      return { status: 'error', message: `HTTP ${response.status}` }
    }
    const payload: unknown = await response.json()
    return parseLatestRelease(payload, currentVersion)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logger.warn(`[updater] Échec de vérification des mises à jour : ${message}`)
    return { status: 'error', message }
  }
}
