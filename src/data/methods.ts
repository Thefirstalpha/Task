import { z } from 'zod'
import { SOURCE_KINDS } from '@shared/ingestion/model'
import { isValidIsoDate } from '@shared/dates'
import { WORKSPACE_METHODS, type WorkspaceMethod } from '@shared/workspace/api'
import { WORKSPACE_INPUTS, type WorkspaceInputs } from '@shared/workspace/schemas'
import { DATABASE_KEY_BYTES } from './db/connection'
import { defineMethod, type MethodDefinition, type MethodTable } from './server'
import type { TaskVault } from './vault'
import { dispatchWorkspace } from './workspace/dispatch'
import { buildWorkspaceExportBundle, renderWorkspaceMarkdownExport } from './workspace/overview'
import { createIngestedSource } from './workspace/sources'

const vaultOpenSchema = z.strictObject({
  key: z.instanceof(Uint8Array).refine((value) => value.length === DATABASE_KEY_BYTES),
  create: z.boolean(),
})

const noParams = z.undefined()
const backupToSchema = z.strictObject({
  targetPath: z.string().min(1).max(4096),
})

const sourceIngestSchema = z.strictObject({
  kind: z.enum(SOURCE_KINDS),
  title: z.string().trim().min(1).max(200),
  senderOrAuthor: z.string().trim().max(200),
  participants: z.array(z.string().trim().min(1).max(160)).max(60),
  occurredAt: z.string().refine(isValidIsoDate),
  rawText: z.string().max(1_000_000),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  externalRef: z.string().max(500),
  attachments: z
    .array(
      z.strictObject({
        filename: z.string().min(1).max(255),
        mimeType: z.string().max(120),
        sizeBytes: z
          .number()
          .int()
          .min(0)
          .max(64 * 1024 * 1024),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        extractedText: z.string().max(500_000),
        storageRef: z.string().min(1).max(128),
        isImage: z.boolean(),
      }),
    )
    .max(64),
})

function workspaceEntry<M extends WorkspaceMethod>(
  vault: TaskVault,
  method: M,
): [string, MethodDefinition] {
  return [
    `workspace:${method}`,
    defineMethod(WORKSPACE_INPUTS[method] as z.ZodType, (input) =>
      dispatchWorkspace(vault.requireDb(), method, input as WorkspaceInputs[M]),
    ),
  ]
}

export function createMethods(vault: TaskVault): MethodTable {
  const workspaceEntries = WORKSPACE_METHODS.map((method) => workspaceEntry(vault, method))

  return Object.fromEntries([
    [
      'vaultOpen',
      defineMethod(vaultOpenSchema, ({ key, create }) => {
        vault.open(key, create)
        return { ok: true as const }
      }),
    ],
    [
      'vaultLock',
      defineMethod(noParams, () => {
        vault.lock()
        return { ok: true as const }
      }),
    ],
    [
      'vaultExportBundle',
      defineMethod(noParams, () => buildWorkspaceExportBundle(vault.requireDb())),
    ],
    [
      'vaultExportMarkdown',
      defineMethod(noParams, () => {
        const bundle = buildWorkspaceExportBundle(vault.requireDb())
        return {
          markdown: renderWorkspaceMarkdownExport(bundle),
          itemCount:
            bundle.projects.length +
            bundle.topics.length +
            bundle.events.length +
            bundle.notes.length +
            bundle.tasks.length,
        }
      }),
    ],
    [
      'vaultBackupTo',
      defineMethod(backupToSchema, ({ targetPath }) => {
        vault.backupTo(targetPath)
        return { ok: true as const }
      }),
    ],
    [
      'sourceIngest',
      defineMethod(sourceIngestSchema, (input) => createIngestedSource(vault.requireDb(), input)),
    ],
    ...workspaceEntries,
  ])
}
