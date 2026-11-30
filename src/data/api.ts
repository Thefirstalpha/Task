import type { WorkspaceInput, WorkspaceMethod, WorkspaceOutput } from '@shared/workspace/api'
import type { WorkspaceExportBundle, WorkspaceResult } from '@shared/workspace/model'
import type { CreateIngestedSourceInput } from './workspace/sources'

export interface ServiceInit {
  kind: 'init'
  vaultDirectory: string
  appVersion: string
}

export type WorkspaceServiceMethods = {
  [M in WorkspaceMethod as `workspace:${M}`]: (
    params: WorkspaceInput<M>,
  ) => Promise<WorkspaceResult<WorkspaceOutput<M>>>
}

export interface DataServiceApi extends WorkspaceServiceMethods {
  vaultOpen(params: { key: Uint8Array; create: boolean }): Promise<{ ok: true }>
  vaultLock(): Promise<{ ok: true }>
  vaultExportBundle(): Promise<WorkspaceExportBundle>
  vaultExportMarkdown(): Promise<{ markdown: string; itemCount: number }>
  vaultBackupTo(params: { targetPath: string }): Promise<{ ok: true }>
  sourceIngest(params: CreateIngestedSourceInput): Promise<{
    sourceId: string
    duplicateOfId: string | null
  }>
}

export type DataServiceMethod = keyof DataServiceApi
export type MethodParams<M extends DataServiceMethod> = Parameters<DataServiceApi[M]>[0]
export type MethodResult<M extends DataServiceMethod> = Awaited<ReturnType<DataServiceApi[M]>>
