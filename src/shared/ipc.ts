import type {
  AiAnalyzeOutcome,
  AiExtractOutcome,
  AiImpactOutcome,
  AiBriefingOutcome,
  AiReformatOutcome,
  AiChatMessage,
  AiChatPageContext,
  AiChatPlanOutcome,
  AiConfigPatch,
  AiConfigView,
  AiDocProposalOutcome,
  AiTestOutcome,
  AiUpdateOutcome,
  DetectedClaudeHelper,
} from './ai/model'
import type { IngestionStageOutcome } from './ingestion/model'
import type { Settings, SettingsPatch } from './settings'
import type { WorkspaceClient } from './workspace/api'

/**
 * Contrat IPC entre le renderer (sandboxé) et le process main (fiable).
 */
export const IPC_CHANNELS = {
  settingsGet: 'task:settings:get',
  settingsUpdate: 'task:settings:update',
  settingsChanged: 'task:settings:changed',
  remindersOpenTask: 'task:reminders:open-task',
  remindersSharingStatus: 'task:reminders:sharing-status',
  appGetInfo: 'task:app:get-info',
  appCheckForUpdates: 'task:app:check-for-updates',
  appDownloadUpdate: 'task:app:download-update',
  appInstallUpdate: 'task:app:install-update',
  appUpdateStatusChanged: 'task:app:update-status-changed',
  appOpenExternal: 'task:app:open-external',
  appReportError: 'task:app:report-error',
  appGetLogs: 'task:app:get-logs',
  appClearLogs: 'task:app:clear-logs',
  vaultGetStatus: 'task:vault:get-status',
  vaultExportJson: 'task:vault:export-json',
  vaultExportMarkdown: 'task:vault:export-markdown',
  vaultBackupDatabase: 'task:vault:backup-database',
  ingestionPickFiles: 'task:ingestion:pick-files',
  ingestionStagePath: 'task:ingestion:stage-path',
  ingestionStageBytes: 'task:ingestion:stage-bytes',
  ingestionStageClipboardPayload: 'task:ingestion:stage-clipboard-payload',
  ingestionPasteSystemClipboard: 'task:ingestion:paste-system-clipboard',
  ingestionReadImageDataUrl: 'task:ingestion:read-image-data-url',
  ingestionOpenAttachment: 'task:ingestion:open-attachment',
  ingestionExportAttachment: 'task:ingestion:export-attachment',
  aiGetConfig: 'task:ai:get-config',
  aiUpdateConfig: 'task:ai:update-config',
  aiDetectHelper: 'task:ai:detect-helper',
  aiTestConnection: 'task:ai:test-connection',
  aiAnalyzeSource: 'task:ai:analyze-source',
  aiExtractSource: 'task:ai:extract-source',
  aiPlanSourceImpact: 'task:ai:plan-source-impact',
  aiPlanChatAction: 'task:ai:plan-chat',
  aiGenerateBriefing: 'task:ai:generate-briefing',
  aiProposeProjectDocs: 'task:ai:propose-project-docs',
  aiReformatNote: 'task:ai:reformat-note',
} as const

export const ERROR_SOURCES = ['render', 'window', 'promise', 'bootstrap'] as const
export type ErrorSource = (typeof ERROR_SOURCES)[number]

export const ERROR_REPORT_LIMITS = {
  message: 1_000,
  stack: 8_000,
  perMinute: 20,
} as const

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface LogEntry {
  id: number
  timestamp: string
  level: LogLevel
  message: string
}

export interface RendererErrorReport {
  source: ErrorSource
  message: string
  stack?: string
  componentStack?: string
}

export type IpcErrorCode = 'FORBIDDEN' | 'INVALID_INPUT' | 'INTERNAL_ERROR'

export interface AppInfo {
  name: string
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
  arch: string
  packaged: boolean
}

export type UpdateCheckResult =
  | { status: 'dev'; currentVersion: string }
  | { status: 'checking'; currentVersion: string }
  | { status: 'up-to-date'; currentVersion: string }
  | {
      status: 'available'
      currentVersion: string
      latestVersion: string
      tag: string
      releaseUrl: string
      assetUrl: string | null
      assetName: string | null
    }
  | {
      status: 'downloading'
      currentVersion: string
      latestVersion: string
      tag: string
      percent: number
    }
  | {
      status: 'downloaded'
      currentVersion: string
      latestVersion: string
      tag: string
    }
  | { status: 'error'; message: string }

export type EncryptionBackend = 'dpapi' | 'keychain' | 'fallback'

export interface VaultStatus {
  state: 'ready' | 'error'
  encrypted: boolean
  backend: EncryptionBackend
}

export type ExportOutcome =
  | { ok: true; filePath: string; itemCount: number }
  | { ok: false; reason: 'cancelled' | 'unavailable' | 'error' }

export type BackupOutcome =
  { ok: true; filePath: string } | { ok: false; reason: 'cancelled' | 'unavailable' | 'error' }

export type AttachmentExportOutcome =
  { ok: true; filePath: string } | { ok: false; reason: 'cancelled' | 'not-found' | 'error' }

/** API exposée au renderer sous `window.task` par le preload (contextBridge). */
export type TeamsSharingState = 'sharing' | 'not-sharing' | 'unknown'

export interface TaskApi {
  readonly platform: string
  readonly settings: {
    get(): Promise<Settings>
    update(patch: SettingsPatch): Promise<Settings>
    onChange(listener: (settings: Settings) => void): () => void
  }
  /** Clic sur une notification de rappel : l'application ouvre la tâche (identifiant validé côté renderer). */
  readonly reminders: {
    onOpenTask(listener: (taskId: string) => void): () => void
    getTeamsSharingStatus(): Promise<TeamsSharingState>
  }
  readonly app: {
    getInfo(): Promise<AppInfo>
    checkForUpdates(input?: { force?: boolean }): Promise<UpdateCheckResult>
    downloadUpdate(): Promise<boolean>
    installUpdate(): Promise<boolean>
    onUpdateStatus(listener: (status: UpdateCheckResult) => void): () => void
    openExternal(url: string): Promise<boolean>
    reportError(report: RendererErrorReport): Promise<void>
    getLogs(): Promise<LogEntry[]>
    clearLogs(): Promise<void>
  }
  readonly vault: {
    getStatus(): Promise<VaultStatus>
    exportJson(): Promise<ExportOutcome>
    exportMarkdown(): Promise<ExportOutcome>
    backupDatabase(): Promise<BackupOutcome>
  }
  readonly ingestion: {
    pickFiles(): Promise<IngestionStageOutcome[]>
    stageDroppedFile(file: File): Promise<IngestionStageOutcome>
    stageBytes(input: {
      fileName: string
      mimeType: string
      bytes: Uint8Array
    }): Promise<IngestionStageOutcome>
    stageClipboardPayload(input: { text?: string; html?: string }): Promise<IngestionStageOutcome>
    pasteFromSystemClipboard(): Promise<IngestionStageOutcome>
    readImageDataUrl(storageRef: string): Promise<string | null>
    openAttachment(storageRef: string): Promise<boolean>
    exportAttachment(input: {
      storageRef: string
      filename: string
    }): Promise<AttachmentExportOutcome>
  }
  readonly ai: {
    getConfig(): Promise<AiConfigView>
    updateConfig(patch: AiConfigPatch): Promise<AiUpdateOutcome>
    detectClaudeHelper(): Promise<DetectedClaudeHelper>
    testConnection(): Promise<AiTestOutcome>
    analyzeSource(input: { sourceId: string }): Promise<AiAnalyzeOutcome>
    extractSource(input: { sourceId: string }): Promise<AiExtractOutcome>
    planSourceImpact(input: { sourceId: string }): Promise<AiImpactOutcome>
    planChatAction(input: {
      message: string
      history?: AiChatMessage[]
      context?: AiChatPageContext
    }): Promise<AiChatPlanOutcome>
    generateBriefing(input?: { force?: boolean }): Promise<AiBriefingOutcome>
    proposeProjectDocs(input: {
      projectId: string
      triggerHint?: string
    }): Promise<AiDocProposalOutcome>
    reformatNote(input: {
      projectId: string | null
      title: string
      bodyMarkdown: string
      kind?: 'note' | 'fact'
    }): Promise<AiReformatOutcome>
  }
  readonly workspace: WorkspaceClient
}
