import { describe, expect, it } from 'vitest'
import { inferMimeFromFilename, isSupportedIngestionExtension, parseIngestedPayload } from './parse'

describe('ingestion/parse helpers & text payloads', () => {
  it('reconnaît les extensions et types MIME supportés', () => {
    expect(isSupportedIngestionExtension('mail.eml')).toBe(true)
    expect(isSupportedIngestionExtension('doc.docx')).toBe(true)
    expect(isSupportedIngestionExtension('sheet.xlsx')).toBe(true)
    expect(isSupportedIngestionExtension('Comité.PPTX')).toBe(true)
    expect(isSupportedIngestionExtension('exe.exe')).toBe(false)
    expect(inferMimeFromFilename('note.md')).toBe('text/markdown')
    expect(inferMimeFromFilename('table.csv')).toBe('text/csv')
    expect(inferMimeFromFilename('unknown.bin')).toBe('application/octet-stream')
  })

  it('parse un fichier texte brut ou Markdown', async () => {
    const md = await parseIngestedPayload({
      kind: 'parse-file',
      fileName: 'compte-rendu.md',
      mimeType: 'text/markdown',
      bytes: Buffer.from('# Réunion\n\nDécision prise.', 'utf8'),
    })
    expect(md.kind).toBe('clipboard')
    expect(md.rawText).toContain('Décision prise.')

    const txt = await parseIngestedPayload({
      kind: 'parse-file',
      fileName: 'notes.txt',
      mimeType: 'text/plain',
      bytes: Buffer.from('Ligne 1\nLigne 2', 'utf8'),
    })
    expect(txt.kind).toBe('clipboard')
    expect(txt.rawText).toContain('Ligne 1')
  })
})
