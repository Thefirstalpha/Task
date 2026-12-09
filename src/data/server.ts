import type { z } from 'zod'
import { describeZodIssues } from '@shared/zod-issues'
import {
  isRpcRequest,
  ServiceError,
  type PortLike,
  type RpcLog,
  type RpcResponse,
  type ServiceErrorCode,
} from './rpc'

export interface MethodDefinition<TSchema extends z.ZodType = z.ZodType> {
  schema: TSchema
  run: (params: z.output<TSchema>) => unknown
}

export type MethodTable = Readonly<Record<string, MethodDefinition>>

export function defineMethod<TSchema extends z.ZodType>(
  schema: TSchema,
  run: (params: z.output<TSchema>) => unknown,
): MethodDefinition {
  return { schema, run: run as (params: unknown) => unknown }
}

/** Au-delà, une méthode est signalée comme lente dans le journal. */
const SLOW_METHOD_MS = 1_000

export type ServiceLogger = (level: RpcLog['level'], message: string) => void

export function createPortLogger(port: PortLike): ServiceLogger {
  return (level, message) => {
    const log: RpcLog = { kind: 'log', level, message }
    port.postMessage(log)
  }
}

export function serveMethods(port: PortLike, methods: MethodTable, log: ServiceLogger): void {
  let queue: Promise<void> = Promise.resolve()

  const reply = (response: RpcResponse): void => port.postMessage(response)

  const handle = async (data: unknown): Promise<void> => {
    if (!isRpcRequest(data)) {
      log('warn', 'Message ignoré : requête mal formée.')
      return
    }
    const fail = (code: ServiceErrorCode): void =>
      reply({ kind: 'response', id: data.id, ok: false, code })

    const method = Object.hasOwn(methods, data.method) ? methods[data.method] : undefined
    if (!method) {
      log('warn', `Méthode inconnue « ${data.method} ».`)
      return fail('UNKNOWN_METHOD')
    }
    const parsed = method.schema.safeParse(data.params)
    if (!parsed.success) {
      const issues = describeZodIssues(parsed.error)
      log('warn', `Requête « ${data.method} » rejetée : paramètres invalides (${issues}).`)
      return fail('INVALID_REQUEST')
    }
    const startedAt = Date.now()
    try {
      const result = await method.run(parsed.data)
      const elapsed = Date.now() - startedAt
      if (elapsed >= SLOW_METHOD_MS)
        log('info', `Méthode « ${data.method} » lente (${elapsed} ms).`)
      reply({ kind: 'response', id: data.id, ok: true, result })
    } catch (error) {
      if (error instanceof ServiceError) {
        log('warn', `Méthode « ${data.method} » refusée : ${error.code}.`)
        return fail(error.code)
      }
      log('error', `Méthode « ${data.method} » en échec : ${describeError(error)}`)
      fail('INTERNAL_ERROR')
    }
  }

  port.on('message', (event) => {
    queue = queue.then(() => handle(event.data))
  })
  port.start?.()
}

export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'valeur non-Error'
  const code = 'code' in error && typeof error.code === 'string' ? ` (${error.code})` : ''
  return `${error.name}${code}`
}
