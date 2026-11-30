import type { ParsedIngestionResult } from '@shared/ingestion/model'

export type ParserRequestPayload =
  | {
      kind: 'parse-file'
      fileName: string
      mimeType: string
      bytes: Uint8Array
    }
  | {
      kind: 'parse-clipboard'
      text?: string
      html?: string
      imageBytes?: Uint8Array
      imageMimeType?: string
      titleHint?: string
    }

export interface ParserRpcRequest {
  id: number
  payload: ParserRequestPayload
}

export type ParserFailureReason = 'invalid-file' | 'too-large' | 'empty' | 'parse-failed'

export type ParserRpcResponse =
  | { id: number; ok: true; result: ParsedIngestionResult }
  | { id: number; ok: false; reason: ParserFailureReason; message: string }
