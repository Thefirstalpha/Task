import { vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings, type SettingsPatch } from '@shared/settings'
import type { TaskApi } from '@shared/ipc'
import type { WorkspaceClient } from '@shared/workspace/api'

export function createFakeTaskApi(overrides: Partial<TaskApi> = {}): {
  api: TaskApi
  updateSettings: ReturnType<typeof vi.fn<(patch: SettingsPatch) => Promise<Settings>>>
} {
  const updateSettings = vi.fn(async (patch: SettingsPatch) => {
    await Promise.resolve()
    return { ...DEFAULT_SETTINGS, ...patch }
  })

  const workspace = new Proxy(
    {},
    {
      get: () => () => Promise.resolve({ ok: true, value: null }),
    },
  ) as WorkspaceClient

  const api: TaskApi = {
    platform: 'win32',
    settings: {
      get: async () => Promise.resolve({ ...DEFAULT_SETTINGS }),
      update: updateSettings,
      onChange: () => () => undefined,
    },
    reminders: {
      onOpenTask: () => () => undefined,
      getTeamsSharingStatus: async () => Promise.resolve('not-sharing' as const),
    },
    app: {
      getInfo: async () =>
        Promise.resolve({
          name: 'Task',
          version: '0.1.0',
          electron: '45.3.3',
          chrome: '136.0.0.0',
          node: '24.12.0',
          platform: 'win32',
          arch: 'x64',
          packaged: false,
        }),
      checkForUpdates: async () => Promise.resolve({ status: 'dev', currentVersion: '0.1.0' }),
      downloadUpdate: async () => Promise.resolve(false),
      installUpdate: async () => Promise.resolve(false),
      onUpdateStatus: () => () => undefined,
      openExternal: async () => Promise.resolve(false),
      reportError: async () => Promise.resolve(),
      getLogs: async () => Promise.resolve([]),
      clearLogs: async () => Promise.resolve(),
    },
    vault: {
      getStatus: async () => Promise.resolve({ state: 'ready', encrypted: true, backend: 'dpapi' }),
      exportJson: async () => Promise.resolve({ ok: false, reason: 'cancelled' }),
      exportMarkdown: async () => Promise.resolve({ ok: false, reason: 'cancelled' }),
      backupDatabase: async () => Promise.resolve({ ok: false, reason: 'cancelled' }),
    },
    ingestion: {
      pickFiles: async () => Promise.resolve([{ ok: false, reason: 'cancelled' }]),
      stageDroppedFile: async () => Promise.resolve({ ok: false, reason: 'invalid-file' }),
      stageBytes: async () => Promise.resolve({ ok: false, reason: 'invalid-file' }),
      stageClipboardPayload: async () => Promise.resolve({ ok: false, reason: 'empty' }),
      pasteFromSystemClipboard: async () => Promise.resolve({ ok: false, reason: 'empty' }),
      readImageDataUrl: async () => Promise.resolve(null),
      openAttachment: async () => Promise.resolve(false),
      exportAttachment: async () => Promise.resolve({ ok: false, reason: 'cancelled' }),
    },
    ai: {
      getConfig: async () =>
        Promise.resolve({
          enabled: false,
          provider: 'anthropic',
          baseUrl: 'https://api.anthropic.com',
          model: 'claude-sonnet-4-5',
          authMode: 'token',
          tokenConfigured: false,
          helperCommand: '',
          helperSource: 'claude-settings',
          ready: false,
          secureStorageAvailable: true,
        }),
      updateConfig: async () => Promise.resolve({ ok: false, reason: 'invalid-url' }),
      detectClaudeHelper: async () => Promise.resolve({ found: false, command: '', baseUrl: '' }),
      testConnection: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
      analyzeSource: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
      extractSource: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
      planSourceImpact: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
      planChatAction: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
      generateBriefing: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
      proposeProjectDocs: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
      reformatNote: async () => Promise.resolve({ ok: false, reason: 'disabled' }),
    },
    workspace,
    ...overrides,
  }

  return { api, updateSettings }
}
