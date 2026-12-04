import { homedir } from 'node:os'
import { join } from 'node:path'
import { app, BrowserWindow, nativeTheme, session } from 'electron'
import { IPC_CHANNELS } from '@shared/ipc'
import { AiConfigStore } from './ai/config-store'
import { AiService } from './ai/service'
import { DataServiceClient } from './data/data-service'
import { seedDemoWorkspace } from './dev/seed-demo'
import { IngestionManager } from './ingestion/ingestion-manager'
import { IngestionParserHost } from './ingestion/parser-host'
import { registerIpcHandlers } from './ipc/register'
import { initFileLogging, logger } from './logger'
import { installApplicationMenu } from './menu'
import { outboundFetch } from './net/outbound-fetch'
import { APP_ENTRY_URL, APP_ORIGIN, registerAppScheme, serveAppProtocol } from './protocol'
import { buildContentSecurityPolicy } from './security/csp'
import { hardenSession, hardenWebContents } from './security/hardening'
import { matchesOrigin, type OriginMatcher } from './security/url'
import { SettingsStore } from './settings/settings-store'
import { applyThemePreference, resolvedTheme, syncWindowChrome } from './theme'
import { initAutoUpdater } from './updater/auto-updater'
import { electronSecureStorage } from './vault/secure-storage'
import type { ReminderScheduler } from './reminders/scheduler'
import type { ScheduledReminderRunner } from './reminders/scheduled'
import {
  focusAppWindow,
  openTaskWindow,
  startScheduledReminders,
  startTaskReminders,
} from './reminders/wiring'
import { VaultManager } from './vault/vault-manager'
import { createMainWindow } from './window'
import { readInitialBounds, trackWindowState } from './window-state/track'

const APP_USER_MODEL_ID = 'app.task.desktop'

// ——— Avant `ready` ————————————————————————————————————————————————
app.enableSandbox()
registerAppScheme()

const devServerUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL

const isolatedUserData = app.isPackaged ? undefined : process.env.TASK_USER_DATA_DIR
if (isolatedUserData) app.setPath('userData', isolatedUserData)

const hiddenWindow = !app.isPackaged && process.env.TASK_HIDDEN_WINDOW === '1'

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows()
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      logger.error('Échec du démarrage', error)
      app.exit(1)
    })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// ——— Démarrage ————————————————————————————————————————————————————
async function start(): Promise<void> {
  initFileLogging(join(app.getPath('userData'), 'logs'), {
    homeDir: homedir(),
    debug: !app.isPackaged,
  })
  if (process.platform === 'win32') app.setAppUserModelId(APP_USER_MODEL_ID)
  installApplicationMenu()

  const devOrigin = devServerUrl ? new URL(devServerUrl) : undefined
  const trustedOrigins: OriginMatcher[] = [
    APP_ORIGIN,
    ...(devOrigin ? [{ protocol: devOrigin.protocol, host: devOrigin.host }] : []),
  ]
  const isTrustedUrl = (url: string): boolean =>
    trustedOrigins.some((origin) => matchesOrigin(url, origin))

  hardenSession(session.defaultSession)
  app.on('web-contents-created', (_event, contents) => hardenWebContents(contents, isTrustedUrl))

  const csp = buildContentSecurityPolicy(devOrigin ? { devServerOrigin: devOrigin.origin } : {})
  serveAppProtocol(join(__dirname, '../renderer'), csp)
  if (devOrigin) {
    session.defaultSession.webRequest.onHeadersReceived(
      { urls: [`${devOrigin.origin}/*`] },
      (details, callback) => {
        callback({
          responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] },
        })
      },
    )
  }

  const vaultDirectory = join(app.getPath('userData'), 'vault')
  const dataService = new DataServiceClient(vaultDirectory, app.getVersion())
  const parserHost = new IngestionParserHost()
  let stopping = false
  let reminders: ReminderScheduler | null = null
  let scheduledReminders: ScheduledReminderRunner | null = null
  app.on('will-quit', (event) => {
    if (stopping) return
    stopping = true
    event.preventDefault()
    reminders?.stop()
    scheduledReminders?.stop()
    Promise.allSettled([dataService.stop(), parserHost.stop()])
      .catch((error: unknown) => logger.error('Arrêt des services en arrière-plan', error))
      .finally(() => app.exit(0))
  })

  const settings = await SettingsStore.open(join(app.getPath('userData'), 'settings.json'))
  applyThemePreference(settings.get().theme)

  const vault = new VaultManager(dataService, electronSecureStorage(), vaultDirectory)
  try {
    const vaultStatus = await vault.unlockAtStartup()
    logger.info(`Coffre : ${vaultStatus.state} (${vaultStatus.backend}).`)
  } catch (error) {
    logger.error('Initialisation du coffre impossible', error)
  }

  if (!app.isPackaged && process.argv.includes('--seed-demo')) {
    await seedDemoWorkspace(vault)
    app.quit()
    return
  }

  const ingestion = new IngestionManager({
    userDataDir: app.getPath('userData'),
    vault,
    parserHost,
  })

  const aiConfig = await AiConfigStore.open(
    join(app.getPath('userData'), 'ai-config.json'),
    electronSecureStorage(),
  )
  const ai = new AiService({
    config: aiConfig,
    vault,
    fetchImpl: outboundFetch,
    readImage: (storageRef) => ingestion.readImageDataUrl(storageRef),
    isImageAnalysisEnabled: () => settings.get().aiImageAnalysis,
  })

  registerIpcHandlers({ settings, vault, ingestion, ai, isTrustedSender: isTrustedUrl })

  reminders = startTaskReminders({
    vault,
    ai,
    settings,
    openTask: (taskId) => openTaskWindow(taskId, IPC_CHANNELS.remindersOpenTask),
  })
  scheduledReminders = startScheduledReminders({
    vault,
    openTask: (taskId) => openTaskWindow(taskId, IPC_CHANNELS.remindersOpenTask),
    focusApp: focusAppWindow,
  })

  settings.onChange((next) => {
    applyThemePreference(next.theme)
    for (const window of BrowserWindow.getAllWindows()) {
      window.setContentProtection(next.contentProtection)
      window.webContents.send(IPC_CHANNELS.settingsChanged, next)
    }
  })
  nativeTheme.on('updated', () => {
    for (const window of BrowserWindow.getAllWindows()) syncWindowChrome(window)
  })

  const windowStateFile = join(app.getPath('userData'), 'window-state.json')
  const openMainWindow = async (): Promise<void> => {
    const window = createMainWindow({
      theme: resolvedTheme(),
      contentProtection: settings.get().contentProtection,
      bounds: await readInitialBounds(windowStateFile),
      hidden: hiddenWindow,
    })
    trackWindowState(window, windowStateFile)
    window.loadURL(devServerUrl ?? APP_ENTRY_URL).catch((error: unknown) => {
      logger.error('Chargement de l’interface impossible', error)
    })
  }

  await openMainWindow()
  initAutoUpdater()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length > 0) return
    openMainWindow().catch((error: unknown) => {
      logger.error('Ouverture de la fenêtre impossible', error)
    })
  })
  logger.info(`Task ${app.getVersion()} démarré (${process.platform}/${process.arch}).`)
}
