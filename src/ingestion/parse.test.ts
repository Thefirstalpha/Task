import { describe, expect, it } from 'vitest'
import { htmlToStructuredText } from './html-sanitize'
import { parseIngestedPayload } from './parse'

function crc32(buf: Buffer): number {
  let crc = 0xffffffff
  for (const byte of buf) {
    crc ^= byte
    for (let i = 0; i < 8; i++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function buildStoredZip(files: Record<string, string>): Uint8Array {
  const localChunks: Buffer[] = []
  const centralChunks: Buffer[] = []
  let offset = 0

  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8')
    const dataBuf = Buffer.from(content, 'utf8')
    const crc = crc32(dataBuf)

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(0, 6)
    localHeader.writeUInt16LE(0, 8) // STORE (uncompressed)
    localHeader.writeUInt32LE(crc, 14)
    localHeader.writeUInt32LE(dataBuf.length, 18)
    localHeader.writeUInt32LE(dataBuf.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4)
    centralHeader.writeUInt16LE(20, 6)
    centralHeader.writeUInt16LE(0, 10)
    centralHeader.writeUInt32LE(crc, 16)
    centralHeader.writeUInt32LE(dataBuf.length, 20)
    centralHeader.writeUInt32LE(dataBuf.length, 24)
    centralHeader.writeUInt16LE(nameBuf.length, 28)
    centralHeader.writeUInt32LE(offset, 42)

    localChunks.push(localHeader, nameBuf, dataBuf)
    centralChunks.push(centralHeader, nameBuf)
    offset += localHeader.length + nameBuf.length + dataBuf.length
  }

  const centralDirSize = centralChunks.reduce((sum, b) => sum + b.length, 0)
  const entryCount = Object.keys(files).length
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entryCount, 8)
  eocd.writeUInt16LE(entryCount, 10)
  eocd.writeUInt32LE(centralDirSize, 12)
  eocd.writeUInt32LE(offset, 16)

  return new Uint8Array(Buffer.concat([...localChunks, ...centralChunks, eocd]))
}

describe('Ingestion parsers', () => {
  it('assainit et structure du HTML sans script ni SVG actif', () => {
    const html = `
      <html><head><style>.x{color:red}</style><script>alert(1)</script></head>
      <body>
        <h2>Point d&rsquo;avancement &amp; risques</h2>
        <ul><li>Valider le SSO</li><li>R&eacute;pondre &agrave; Yannick</li></ul>
        <svg onload="evil()"></svg>
      </body></html>
    `
    const text = htmlToStructuredText(html)
    expect(text).toContain('## Point d’avancement & risques')
    expect(text).toContain('- Valider le SSO')
    expect(text).toContain('- Répondre à Yannick')
    expect(text).not.toContain('alert')
    expect(text).not.toContain('evil')
  })

  it('parse un fichier .eml multipart avec pièces jointes et mots encodés RFC 2047', async () => {
    const attachmentText = Buffer.from('Checklist sécurité\nMFA requis').toString('base64')
    const rawEml = [
      'From: =?utf-8?Q?Paul_Martin?= <paul@example.com>',
      'To: Claire <claire@example.com>',
      'Subject: =?utf-8?B?UiVDM0VBdW5pb24gSUFN?=',
      'Date: Tue, 24 Nov 2026 09:30:00 +0100',
      'Message-ID: <abc-123@example.com>',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="BOUND"',
      '',
      '--BOUND',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Bonjour Claire,',
      'Merci de valider la migration Okta avant vendredi.',
      '--BOUND',
      'Content-Type: text/plain; name="notes.txt"',
      'Content-Disposition: attachment; filename="notes.txt"',
      'Content-Transfer-Encoding: base64',
      '',
      attachmentText,
      '--BOUND--',
    ].join('\r\n')

    const res = await parseIngestedPayload({
      kind: 'parse-file',
      fileName: 'reunion.eml',
      mimeType: 'message/rfc822',
      bytes: Buffer.from(rawEml, 'utf8'),
    })

    expect(res.kind).toBe('email')
    expect(res.senderOrAuthor).toBe('Paul Martin <paul@example.com>')
    expect(res.occurredAt).toBe('2026-11-24')
    expect(res.externalRef).toBe('<abc-123@example.com>')
    expect(res.rawText).toContain('Merci de valider la migration Okta')
    expect(res.attachments).toHaveLength(1)
    expect(res.attachments[0]?.filename).toBe('notes.txt')
    expect(res.attachments[0]?.extractedText).toContain('MFA requis')
  })

  it('extrait le texte d’un .docx sans tenir compte d’un DOCTYPE injecté', async () => {
    const docx = buildStoredZip({
      'word/document.xml': `<?xml version="1.0"?>
        <!DOCTYPE foo [<!ENTITY xx SYSTEM "file:///etc/passwd">]>
        <w:document><w:body>
          <w:p><w:r><w:t>Compte-rendu architecture</w:t></w:r></w:p>
          <w:p><w:r><w:t>Action :</w:t><w:tab/><w:t>Déployer SQLCipher</w:t></w:r></w:p>
        </w:body></w:document>`,
    })

    const res = await parseIngestedPayload({
      kind: 'parse-file',
      fileName: 'cadrage.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      bytes: docx,
    })

    expect(res.kind).toBe('document')
    expect(res.title).toBe('cadrage')
    expect(res.rawText).toContain('Compte-rendu architecture')
    expect(res.rawText).toContain('Action :\tDéployer SQLCipher')
  })

  it('détecte un extrait Teams depuis le presse-papiers', async () => {
    const res = await parseIngestedPayload({
      kind: 'parse-clipboard',
      text: 'Yannick [14:32]\nPeux-tu me renvoyer le chiffrage sécurité demain ?',
    })
    expect(res.kind).toBe('teams')
    expect(res.title).toContain('Yannick')
    expect(res.rawText).toContain('chiffrage sécurité')
  })
})
