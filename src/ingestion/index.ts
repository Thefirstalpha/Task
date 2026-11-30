import { parseIngestedPayload } from './parse'
import type { ParserFailureReason, ParserRpcRequest, ParserRpcResponse } from './protocol'

function isRpcRequest(value: unknown): value is ParserRpcRequest {
  if (typeof value !== 'object' || value === null) return false
  const obj = value as Record<string, unknown>
  return typeof obj.id === 'number' && typeof obj.payload === 'object' && obj.payload !== null
}

function classifyFailure(error: unknown): ParserFailureReason {
  const msg = error instanceof Error ? error.message.toLowerCase() : ''
  if (msg.includes('volumineu') || msg.includes('limites')) return 'too-large'
  if (msg.includes('vide')) return 'empty'
  if (msg.includes('extension')) return 'invalid-file'
  return 'parse-failed'
}

process.parentPort.once('message', (event) => {
  const [port] = event.ports
  if (!port) {
    process.exit(1)
  }

  port.on('message', (msgEvent) => {
    const data: unknown = msgEvent.data
    if (!isRpcRequest(data)) return

    void parseIngestedPayload(data.payload)
      .then((result): ParserRpcResponse => ({ id: data.id, ok: true, result }))
      .catch((error: unknown): ParserRpcResponse => ({
        id: data.id,
        ok: false,
        reason: classifyFailure(error),
        message: error instanceof Error ? error.message : 'Erreur de lecture inconnue',
      }))
      .then((response) => {
        port.postMessage(response)
      })
  })
  port.start()
})
