import { app, BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import { IPC_CHANNELS, type UpdateCheckResult } from '@shared/ipc'
import { logger } from '../logger'

let currentStatus: UpdateCheckResult = {
  status: app.isPackaged ? 'up-to-date' : 'dev',
  currentVersion: app.getVersion(),
}
let initialized = false

function broadcastStatus(next: UpdateCheckResult): void {
  currentStatus = next
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(IPC_CHANNELS.appUpdateStatusChanged, next)
    }
  }
}

function normalizeTag(version: string): string {
  const clean = version.trim().replace(/^v/, '')
  return `v${clean}`
}

/**
 * Initialise la mise à jour automatique (`electron-updater`) en mode packagé :
 * vérifie au démarrage, télécharge silencieusement en arrière-plan et installe
 * au redémarrage ou à la fermeture de l'application.
 */
export function initAutoUpdater(): void {
  if (initialized) return
  initialized = true

  if (!app.isPackaged) {
    currentStatus = { status: 'dev', currentVersion: app.getVersion() }
    return
  }

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.logger = {
    info: (msg) => logger.info(`[updater] ${String(msg)}`),
    warn: (msg) => logger.warn(`[updater] ${String(msg)}`),
    error: (msg) => logger.error(`[updater] ${String(msg)}`),
    debug: () => undefined,
  }

  autoUpdater.on('checking-for-update', () => {
    broadcastStatus({ status: 'checking', currentVersion: app.getVersion() })
  })

  autoUpdater.on('update-available', (info) => {
    const latestVersion = info.version.replace(/^v/, '')
    broadcastStatus({
      status: 'downloading',
      currentVersion: app.getVersion(),
      latestVersion,
      tag: normalizeTag(info.version),
      percent: 0,
    })
  })

  autoUpdater.on('download-progress', (progress) => {
    if (currentStatus.status !== 'downloading') return
    broadcastStatus({
      ...currentStatus,
      percent: Math.max(0, Math.min(100, Math.round(progress.percent))),
    })
  })

  autoUpdater.on('update-downloaded', (info) => {
    const latestVersion = info.version.replace(/^v/, '')
    broadcastStatus({
      status: 'downloaded',
      currentVersion: app.getVersion(),
      latestVersion,
      tag: normalizeTag(info.version),
    })
  })

  autoUpdater.on('update-not-available', () => {
    broadcastStatus({ status: 'up-to-date', currentVersion: app.getVersion() })
  })

  autoUpdater.on('error', (error) => {
    const message = error instanceof Error ? error.message : String(error)
    logger.warn(`[updater] Erreur auto-update : ${message}`)
    broadcastStatus({ status: 'error', message })
  })

  void autoUpdater.checkForUpdates().catch((error: unknown) => {
    logger.warn('[updater] Vérification au démarrage échouée', error)
  })
}

export async function triggerUpdateCheck(force = false): Promise<UpdateCheckResult> {
  if (!app.isPackaged && !force) {
    return { status: 'dev', currentVersion: app.getVersion() }
  }
  if (!app.isPackaged) {
    return { status: 'dev', currentVersion: app.getVersion() }
  }
  if (currentStatus.status === 'downloaded' || currentStatus.status === 'downloading') {
    return currentStatus
  }
  try {
    await autoUpdater.checkForUpdates()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logger.warn(`[updater] Vérification manuelle échouée : ${message}`)
    broadcastStatus({ status: 'error', message })
  }
  return currentStatus
}

export function installDownloadedUpdate(): boolean {
  if (!app.isPackaged || currentStatus.status !== 'downloaded') {
    return false
  }
  autoUpdater.quitAndInstall(false, true)
  return true
}
