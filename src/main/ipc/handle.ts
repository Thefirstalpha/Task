import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { z } from 'zod'
import { describeZodIssues } from '@shared/zod-issues'
import type { IpcErrorCode } from '@shared/ipc'
import { logger } from '../logger'

/** Erreur renvoyée au renderer : un code, jamais de détail interne. */
export class IpcError extends Error {
  constructor(readonly code: IpcErrorCode) {
    super(code)
    this.name = 'IpcError'
  }
}

export type TrustedSenderCheck = (frameUrl: string) => boolean

/** Au-delà, un appel IPC est signalé comme lent dans le journal. */
const SLOW_CALL_MS = 1_500

/** Code d'échec d'un résultat `{ ok: false, reason | error }`, sinon `null`. */
export function failureCodeOf(result: unknown): string | null {
  if (typeof result !== 'object' || result === null) return null
  const outcome = result as { ok?: unknown; reason?: unknown; error?: unknown }
  if (outcome.ok !== false) return null
  if (typeof outcome.reason === 'string') return outcome.reason
  if (typeof outcome.error === 'string') return outcome.error
  return 'inconnu'
}

/**
 * Fabrique de handlers IPC sûrs :
 *  1. vérifie l'origine de l'émetteur ;
 *  2. valide l'entrée via zod ;
 *  3. masque les erreurs internes derrière un code.
 */
export function createHandleFactory(isTrustedSender: TrustedSenderCheck) {
  return function handle<TSchema extends z.ZodType, TResult>(
    channel: string,
    schema: TSchema,
    handler: (input: z.output<TSchema>, event: IpcMainInvokeEvent) => TResult | Promise<TResult>,
  ): void {
    ipcMain.handle(channel, async (event, payload: unknown) => {
      const frame = event.senderFrame
      if (!frame || !isTrustedSender(frame.url)) {
        logger.warn(`IPC « ${channel} » refusé : émetteur non autorisé.`)
        throw new IpcError('FORBIDDEN')
      }
      const parsed = schema.safeParse(payload)
      if (!parsed.success) {
        const issues = describeZodIssues(parsed.error)
        logger.warn(`IPC « ${channel} » rejeté : entrée invalide (${issues}).`)
        throw new IpcError('INVALID_INPUT')
      }
      const startedAt = Date.now()
      try {
        const result = await handler(parsed.data, event)
        const elapsed = Date.now() - startedAt
        const failure = failureCodeOf(result)
        if (failure) logger.info(`IPC « ${channel} » terminé en échec (${failure}, ${elapsed} ms).`)
        else if (elapsed >= SLOW_CALL_MS) logger.info(`IPC « ${channel} » lent (${elapsed} ms).`)
        else logger.debug(`IPC « ${channel} » (${elapsed} ms).`)
        return result
      } catch (error) {
        logger.error(`IPC « ${channel} » en échec après ${Date.now() - startedAt} ms`, error)
        throw new IpcError('INTERNAL_ERROR')
      }
    })
  }
}
