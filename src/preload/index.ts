import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type {
  AiAnalyzeOutcome,
  AiExtractOutcome,
  AiImpactOutcome,
  AiBriefingOutcome,
  AiReformatOutcome,
  AiChatPlanOutcome,
  AiConfigView,
  AiDocProposalOutcome,
  AiTestOutcome,
  AiUpdateOutcome,
  DetectedClaudeHelper,
} from '@shared/ai/model'
import { MAX_INGESTION_BYTES, type IngestionStageOutcome } from '@shared/ingestion/model'
import {
  IPC_CHANNELS,
  type AppInfo,
  type AttachmentExportOutcome,
  type BackupOutcome,
  type ExportOutcome,
  type LogEntry,
  type TaskApi,
  type TeamsSharingState,
  type UpdateCheckResult,
  type VaultStatus,
} from '@shared/ipc'
import type { Settings } from '@shared/settings'
import { WORKSPACE_METHODS, workspaceChannel, type WorkspaceClient } from '@shared/workspace/api'

/**
 * Pont minimal et typé entre le renderer (sandboxé) et le process main.
 */
const remindersApi: TaskApi['reminders'] = Object.freeze({
  onOpenTask: (listener) => {
    const handler = (_event: IpcRendererEvent, taskId: string): void => listener(taskId)
    ipcRenderer.on(IPC_CHANNELS.remindersOpenTask, handler)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.remindersOpenTask, handler)
    }
  },
  getTeamsSharingStatus: () =>
    ipcRenderer.invoke(IPC_CHANNELS.remindersSharingStatus) as Promise<TeamsSharingState>,
})

const settingsApi: TaskApi['settings'] = Object.freeze({
  get: () => ipcRenderer.invoke(IPC_CHANNELS.settingsGet) as Promise<Settings>,
  update: (patch) => ipcRenderer.invoke(IPC_CHANNELS.settingsUpdate, patch) as Promise<Settings>,
  onChange: (listener) => {
    const handler = (_event: IpcRendererEvent, settings: Settings): void => listener(settings)
    ipcRenderer.on(IPC_CHANNELS.settingsChanged, handler)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.settingsChanged, handler)
    }
  },
})

const appApi: TaskApi['app'] = Object.freeze({
  getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.appGetInfo) as Promise<AppInfo>,
  checkForUpdates: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.appCheckForUpdates, input) as Promise<UpdateCheckResult>,
  downloadUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.appDownloadUpdate) as Promise<boolean>,
  installUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.appInstallUpdate) as Promise<boolean>,
  onUpdateStatus: (listener) => {
    const handler = (_event: IpcRendererEvent, status: UpdateCheckResult): void => listener(status)
    ipcRenderer.on(IPC_CHANNELS.appUpdateStatusChanged, handler)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.appUpdateStatusChanged, handler)
    }
  },
  openExternal: (url) => ipcRenderer.invoke(IPC_CHANNELS.appOpenExternal, url) as Promise<boolean>,
  reportError: (report) => ipcRenderer.invoke(IPC_CHANNELS.appReportError, report) as Promise<void>,
  getLogs: () => ipcRenderer.invoke(IPC_CHANNELS.appGetLogs) as Promise<LogEntry[]>,
  clearLogs: () => ipcRenderer.invoke(IPC_CHANNELS.appClearLogs) as Promise<void>,
})

const vaultApi: TaskApi['vault'] = Object.freeze({
  getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.vaultGetStatus) as Promise<VaultStatus>,
  exportJson: () => ipcRenderer.invoke(IPC_CHANNELS.vaultExportJson) as Promise<ExportOutcome>,
  exportMarkdown: () =>
    ipcRenderer.invoke(IPC_CHANNELS.vaultExportMarkdown) as Promise<ExportOutcome>,
  backupDatabase: () =>
    ipcRenderer.invoke(IPC_CHANNELS.vaultBackupDatabase) as Promise<BackupOutcome>,
})

const ingestionMethods: TaskApi['ingestion'] = {
  pickFiles: () =>
    ipcRenderer.invoke(IPC_CHANNELS.ingestionPickFiles) as Promise<IngestionStageOutcome[]>,
  stageDroppedFile: async (file: File): Promise<IngestionStageOutcome> => {
    const filePath = webUtils.getPathForFile(file)
    if (filePath) {
      return ipcRenderer.invoke(
        IPC_CHANNELS.ingestionStagePath,
        filePath,
      ) as Promise<IngestionStageOutcome>
    }
    if (file.size === 0) return { ok: false, reason: 'empty' }
    if (file.size > MAX_INGESTION_BYTES) return { ok: false, reason: 'too-large' }
    const bytes = new Uint8Array(await file.arrayBuffer())
    return ipcRenderer.invoke(IPC_CHANNELS.ingestionStageBytes, {
      fileName: file.name,
      mimeType: file.type,
      bytes,
    }) as Promise<IngestionStageOutcome>
  },
  stageBytes: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.ingestionStageBytes, input) as Promise<IngestionStageOutcome>,
  stageClipboardPayload: (input) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.ingestionStageClipboardPayload,
      input,
    ) as Promise<IngestionStageOutcome>,
  pasteFromSystemClipboard: () =>
    ipcRenderer.invoke(
      IPC_CHANNELS.ingestionPasteSystemClipboard,
    ) as Promise<IngestionStageOutcome>,
  readImageDataUrl: (storageRef) =>
    ipcRenderer.invoke(IPC_CHANNELS.ingestionReadImageDataUrl, storageRef) as Promise<
      string | null
    >,
  openAttachment: (storageRef) =>
    ipcRenderer.invoke(IPC_CHANNELS.ingestionOpenAttachment, storageRef) as Promise<boolean>,
  exportAttachment: (input) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.ingestionExportAttachment,
      input,
    ) as Promise<AttachmentExportOutcome>,
}
const ingestionApi: TaskApi['ingestion'] = Object.freeze(ingestionMethods)

const aiMethods: TaskApi['ai'] = {
  getConfig: () => ipcRenderer.invoke(IPC_CHANNELS.aiGetConfig) as Promise<AiConfigView>,
  updateConfig: (patch) =>
    ipcRenderer.invoke(IPC_CHANNELS.aiUpdateConfig, patch) as Promise<AiUpdateOutcome>,
  detectClaudeHelper: () =>
    ipcRenderer.invoke(IPC_CHANNELS.aiDetectHelper) as Promise<DetectedClaudeHelper>,
  testConnection: () => ipcRenderer.invoke(IPC_CHANNELS.aiTestConnection) as Promise<AiTestOutcome>,
  analyzeSource: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.aiAnalyzeSource, input) as Promise<AiAnalyzeOutcome>,
  extractSource: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.aiExtractSource, input) as Promise<AiExtractOutcome>,
  planSourceImpact: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.aiPlanSourceImpact, input) as Promise<AiImpactOutcome>,
  planChatAction: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.aiPlanChatAction, input) as Promise<AiChatPlanOutcome>,
  generateBriefing: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.aiGenerateBriefing, input) as Promise<AiBriefingOutcome>,
  proposeProjectDocs: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.aiProposeProjectDocs, input) as Promise<AiDocProposalOutcome>,
  reformatNote: (input) =>
    ipcRenderer.invoke(IPC_CHANNELS.aiReformatNote, input) as Promise<AiReformatOutcome>,
}
const aiApi: TaskApi['ai'] = Object.freeze(aiMethods)

const workspaceApi = Object.freeze(
  Object.fromEntries(
    WORKSPACE_METHODS.map((method) => [
      method,
      (input: unknown) => ipcRenderer.invoke(workspaceChannel(method), input),
    ]),
  ),
) as WorkspaceClient

const api: TaskApi = Object.freeze({
  platform: process.platform,
  settings: settingsApi,
  reminders: remindersApi,
  app: appApi,
  vault: vaultApi,
  ingestion: ingestionApi,
  ai: aiApi,
  workspace: workspaceApi,
})

contextBridge.exposeInMainWorld('task', api)
