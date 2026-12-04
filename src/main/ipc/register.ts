import { app, shell } from 'electron'
import { z } from 'zod'
import {
  aiAnalyzeInputSchema,
  aiBriefingGenerateSchema,
  aiChatPromptSchema,
  aiConfigPatchSchema,
  aiProjectDocsPromptSchema,
  aiReformatNoteSchema,
} from '@shared/ai/schemas'
import { MAX_INGESTION_BYTES } from '@shared/ingestion/model'
import { isOpenableLinkUrl } from '@shared/links'
import { ERROR_REPORT_LIMITS, IPC_CHANNELS, type AppInfo } from '@shared/ipc'
import { settingsPatchSchema } from '@shared/settings-schema'
import { WORKSPACE_METHODS, workspaceChannel } from '@shared/workspace/api'
import { WORKSPACE_INPUTS } from '@shared/workspace/schemas'
import type { AiService } from '../ai/service'
import type { IngestionManager } from '../ingestion/ingestion-manager'
import { clearLogs, getRecentLogs, logger } from '../logger'
import { detectTeamsSharing } from '../reminders/sharing-detector'
import type { SettingsStore } from '../settings/settings-store'
import {
  installDownloadedUpdate,
  startUpdateDownload,
  triggerUpdateCheck,
} from '../updater/auto-updater'
import type { VaultManager } from '../vault/vault-manager'
import { createHandleFactory, type TrustedSenderCheck } from './handle'
import { createRateLimiter } from './rate-limit'
import { errorReportSchema } from './schemas'

interface IpcDependencies {
  settings: SettingsStore
  vault: VaultManager
  ingestion: IngestionManager
  ai: AiService
  isTrustedSender: TrustedSenderCheck
}

const noInput = z.undefined()
const checkUpdatesSchema = z.strictObject({ force: z.boolean().optional() }).optional()
const filePathSchema = z.string().min(1).max(4096)
const storageRefSchema = z.string().regex(/^[0-9a-f]{64}\.[a-z0-9]{1,8}$/)
const stageBytesSchema = z.strictObject({
  fileName: z.string().min(1).max(255),
  mimeType: z.string().max(120),
  bytes: z
    .instanceof(Uint8Array)
    .refine((value) => value.byteLength > 0 && value.byteLength <= MAX_INGESTION_BYTES),
})
const stageClipboardSchema = z.strictObject({
  text: z.string().max(1_000_000).optional(),
  html: z.string().max(2_000_000).optional(),
})
const exportAttachmentSchema = z.strictObject({
  storageRef: storageRefSchema,
  filename: z.string().min(1).max(255),
})

export function registerIpcHandlers({
  settings,
  vault,
  ingestion,
  ai,
  isTrustedSender,
}: IpcDependencies): void {
  const handle = createHandleFactory(isTrustedSender)

  handle(IPC_CHANNELS.settingsGet, noInput, () => settings.get())

  handle(IPC_CHANNELS.settingsUpdate, settingsPatchSchema, (patch) => settings.update(patch))
  handle(IPC_CHANNELS.remindersSharingStatus, noInput, () => detectTeamsSharing())

  handle(IPC_CHANNELS.appGetInfo, noInput, (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    packaged: app.isPackaged,
  }))

  handle(IPC_CHANNELS.appCheckForUpdates, checkUpdatesSchema, (input) =>
    triggerUpdateCheck(input?.force ?? false),
  )

  handle(IPC_CHANNELS.appDownloadUpdate, noInput, () => startUpdateDownload())

  handle(IPC_CHANNELS.appInstallUpdate, noInput, () => installDownloadedUpdate())

  // Lien cliqué explicitement par l'utilisateur dans un contenu (note, doc, réponse IA).
  handle(IPC_CHANNELS.appOpenExternal, z.string().max(2048), async (url) => {
    if (!isOpenableLinkUrl(url)) return false
    await shell.openExternal(url)
    return true
  })

  const allowErrorReport = createRateLimiter(ERROR_REPORT_LIMITS.perMinute, 60_000)
  handle(IPC_CHANNELS.appReportError, errorReportSchema, (report) => {
    if (!allowErrorReport()) return
    const details = [report.stack, report.componentStack].filter(Boolean).join('\n')
    logger.error(`Erreur de l’interface (${report.source}) : ${report.message}\n${details}`)
  })

  handle(IPC_CHANNELS.appGetLogs, noInput, () => getRecentLogs())
  handle(IPC_CHANNELS.appClearLogs, noInput, () => clearLogs())

  // Coffre chiffré (session Windows) et exports locaux.
  handle(IPC_CHANNELS.vaultGetStatus, noInput, () => vault.status())
  handle(IPC_CHANNELS.vaultExportJson, noInput, () => vault.exportJson())
  handle(IPC_CHANNELS.vaultExportMarkdown, noInput, () => vault.exportMarkdown())
  handle(IPC_CHANNELS.vaultBackupDatabase, noInput, () => vault.backupDatabase())

  // Ingestion locale (.msg, .eml, PDF, docx, images et presse-papiers).
  handle(IPC_CHANNELS.ingestionPickFiles, noInput, () => ingestion.pickFiles())
  handle(IPC_CHANNELS.ingestionStagePath, filePathSchema, (path) => ingestion.stageFilePath(path))
  handle(IPC_CHANNELS.ingestionStageBytes, stageBytesSchema, (input) => ingestion.stageBytes(input))
  handle(IPC_CHANNELS.ingestionStageClipboardPayload, stageClipboardSchema, (input) =>
    ingestion.stageClipboardPayload(input),
  )
  handle(IPC_CHANNELS.ingestionPasteSystemClipboard, noInput, () =>
    ingestion.pasteFromSystemClipboard(),
  )
  handle(IPC_CHANNELS.ingestionReadImageDataUrl, storageRefSchema, (storageRef) =>
    ingestion.readImageDataUrl(storageRef),
  )
  handle(IPC_CHANNELS.ingestionOpenAttachment, storageRefSchema, (storageRef) =>
    ingestion.openAttachment(storageRef),
  )
  handle(
    IPC_CHANNELS.ingestionExportAttachment,
    exportAttachmentSchema,
    ({ storageRef, filename }) => ingestion.exportAttachment(storageRef, filename),
  )

  // Moteur IA : configuration, test de connexion et analyse d'une source (proposition à valider).
  handle(IPC_CHANNELS.aiGetConfig, noInput, () => ai.getConfig())
  handle(IPC_CHANNELS.aiUpdateConfig, aiConfigPatchSchema, (patch) => ai.updateConfig(patch))
  handle(IPC_CHANNELS.aiDetectHelper, noInput, () => ai.detectClaudeHelper())
  handle(IPC_CHANNELS.aiTestConnection, noInput, () => ai.testConnection())
  handle(IPC_CHANNELS.aiAnalyzeSource, aiAnalyzeInputSchema, ({ sourceId }) =>
    ai.analyzeSource(sourceId),
  )
  handle(IPC_CHANNELS.aiExtractSource, aiAnalyzeInputSchema, ({ sourceId }) =>
    ai.extractSource(sourceId),
  )
  handle(IPC_CHANNELS.aiPlanSourceImpact, aiAnalyzeInputSchema, ({ sourceId }) =>
    ai.planSourceImpact(sourceId),
  )
  handle(IPC_CHANNELS.aiPlanChatAction, aiChatPromptSchema, ({ message, history, context }) =>
    ai.planChatAction(message, context, history),
  )
  handle(IPC_CHANNELS.aiGenerateBriefing, aiBriefingGenerateSchema.optional(), (input) =>
    ai.generateDailyBriefing(input?.force ?? false),
  )
  handle(
    IPC_CHANNELS.aiProposeProjectDocs,
    aiProjectDocsPromptSchema,
    ({ projectId, triggerHint }) => ai.proposeProjectDocs(projectId, triggerHint),
  )
  handle(IPC_CHANNELS.aiReformatNote, aiReformatNoteSchema, (input) => ai.reformatNote(input))

  // Domaine Workspace : un canal dédié et validé par méthode.
  for (const method of WORKSPACE_METHODS) {
    handle(workspaceChannel(method), WORKSPACE_INPUTS[method], (input) =>
      vault.workspace(method, input as never),
    )
  }
}
