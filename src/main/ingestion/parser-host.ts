import { join } from 'node:path'
import { MessageChannelMain, utilityProcess, type UtilityProcess } from 'electron'
import type { ParsedIngestionResult } from '@shared/ingestion/model'
import type {
  ParserFailureReason,
  ParserRequestPayload,
  ParserRpcRequest,
  ParserRpcResponse,
} from '../../ingestion/protocol'
import { logger } from '../logger'

interface PendingParse {
  resolve: (value: ParsedIngestionResult) => void
  reject: (reason: ParserParseError) => void
  timer: NodeJS.Timeout
}

export class ParserParseError extends Error {
  constructor(
    readonly reason: ParserFailureReason,
    message: string,
  ) {
    super(message)
    this.name = 'ParserParseError'
  }
}

const PARSE_TIMEOUT_MS = 30_000

/**
 * Hôte isolé (`utilityProcess`) pour l'extraction `.msg`, `.eml`, PDF et `.docx`
 * sans exposer Electron ni le coffre aux données brutes non fiables.
 */
export class IngestionParserHost {
  private child: UtilityProcess | null = null
  private port: Electron.MessagePortMain | null = null
  private nextId = 1
  private readonly pending = new Map<number, PendingParse>()

  parse(payload: ParserRequestPayload): Promise<ParsedIngestionResult> {
    const port = this.ensureStarted()
    const id = this.nextId++
    const request: ParserRpcRequest = { id, payload }

    return new Promise<ParsedIngestionResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        this.killChild()
        reject(new ParserParseError('parse-failed', 'Délai de lecture dépassé'))
      }, PARSE_TIMEOUT_MS)

      this.pending.set(id, { resolve, reject, timer })
      port.postMessage(request)
    })
  }

  async stop(): Promise<void> {
    const child = this.child
    if (!child) return
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        child.kill()
        resolve()
      }, 2_000)
      child.once('exit', () => {
        clearTimeout(timer)
        resolve()
      })
      this.port?.close()
      child.kill()
    })
    this.child = null
    this.port = null
  }

  private ensureStarted(): Electron.MessagePortMain {
    if (this.child && this.port) return this.port

    const child = utilityProcess.fork(join(__dirname, 'ingestion-parser.js'), [], {
      serviceName: 'Task — parseur d’ingestion',
      stdio: 'ignore',
    })
    const { port1, port2 } = new MessageChannelMain()
    child.postMessage({ kind: 'init' }, [port2])

    port1.on('message', (event) => this.onMessage(event.data))
    port1.start()
    child.once('exit', (code) => this.onExit(child, code))

    this.child = child
    this.port = port1
    return port1
  }

  private onMessage(data: unknown): void {
    if (typeof data !== 'object' || data === null) return
    const response = data as ParserRpcResponse
    const entry = this.pending.get(response.id)
    if (!entry) return

    clearTimeout(entry.timer)
    this.pending.delete(response.id)
    if (response.ok) entry.resolve(response.result)
    else entry.reject(new ParserParseError(response.reason, response.message))
  }

  private onExit(child: UtilityProcess, code: number): void {
    if (this.child !== child) return
    if (code !== 0) logger.warn(`Parseur d’ingestion arrêté (code ${code}).`)
    this.child = null
    this.port = null
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(new ParserParseError('parse-failed', 'Processus de lecture interrompu'))
    }
    this.pending.clear()
  }

  private killChild(): void {
    this.port?.close()
    this.child?.kill()
    this.child = null
    this.port = null
  }
}
