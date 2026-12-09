import { describe, expect, it } from 'vitest'
import { parseIngestedPayload } from './parse'
import { parseNotesXml, parsePptxBytes, parseSlideXml, resolvePartPath } from './presentation'

/** Archive ZIP minimale sans compression (suffisant pour les tests du lecteur). */
function buildZip(files: Record<string, string>): Uint8Array {
  const parts: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8')
    const data = Buffer.from(content, 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    parts.push(local, nameBuf, data)

    const dir = Buffer.alloc(46)
    dir.writeUInt32LE(0x02014b50, 0)
    dir.writeUInt32LE(data.length, 20)
    dir.writeUInt32LE(data.length, 24)
    dir.writeUInt16LE(nameBuf.length, 28)
    dir.writeUInt32LE(offset, 42)
    central.push(dir, nameBuf)
    offset += 30 + nameBuf.length + data.length
  }
  const centralBuf = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(Object.keys(files).length, 8)
  eocd.writeUInt16LE(Object.keys(files).length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return new Uint8Array(Buffer.concat([...parts, centralBuf, eocd]))
}

const shape = (phType: string | null, paragraphs: string[]) =>
  `<p:sp><p:nvSpPr><p:nvPr>${phType ? `<p:ph type="${phType}"/>` : ''}</p:nvPr></p:nvSpPr>` +
  `<p:txBody>${paragraphs.map((p) => `<a:p><a:r><a:t>${p}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`

const slide = (body: string, attrs = '') =>
  `<?xml version="1.0"?><p:sld ${attrs}><p:cSld><p:spTree>${body}</p:spTree></p:cSld></p:sld>`

const rels = (items: [string, string, string][]) =>
  `<Relationships>${items
    .map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`)
    .join('')}</Relationships>`

const NOTES_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide'
const SLIDE_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide'

describe('présentations : .pptx', () => {
  it('résout les cibles relatives des relations', () => {
    expect(resolvePartPath('ppt/slides', '../notesSlides/notesSlide1.xml')).toBe(
      'ppt/notesSlides/notesSlide1.xml',
    )
    expect(resolvePartPath('ppt', 'slides/slide2.xml')).toBe('ppt/slides/slide2.xml')
    expect(resolvePartPath('ppt', '/ppt/slides/slide3.xml')).toBe('ppt/slides/slide3.xml')
  })

  it('sépare le titre du corps, garde les sauts de ligne et ignore les champs', () => {
    const xml = slide(
      shape('title', ['Roadmap &amp; jalons']) +
        `<p:sp><p:txBody><a:p><a:r><a:t>MEP</a:t></a:r><a:br/><a:r><a:t>le 12 mars</a:t></a:r></a:p>` +
        `<a:p><a:fld type="slidenum"><a:t>4</a:t></a:fld></a:p></p:txBody></p:sp>`,
    )
    expect(parseSlideXml(xml)).toEqual({
      title: 'Roadmap & jalons',
      body: 'MEP\nle 12 mars',
      hidden: false,
    })
  })

  it('convertit un tableau de diapositive en tableau Markdown, à sa place', () => {
    const xml = slide(
      shape(null, ['Avant']) +
        `<p:graphicFrame><a:graphic><a:graphicData><a:tbl>` +
        `<a:tr><a:tc><a:txBody><a:p><a:r><a:t>Lot</a:t></a:r></a:p></a:txBody></a:tc>` +
        `<a:tc><a:txBody><a:p><a:r><a:t>Statut</a:t></a:r></a:p></a:txBody></a:tc></a:tr>` +
        `<a:tr><a:tc><a:txBody><a:p><a:r><a:t>M6</a:t></a:r></a:p></a:txBody></a:tc>` +
        `<a:tc><a:txBody><a:p><a:r><a:t>OK</a:t></a:r></a:p></a:txBody></a:tc></a:tr>` +
        `</a:tbl></a:graphicData></a:graphic></p:graphicFrame>` +
        shape(null, ['Après']),
    )
    expect(parseSlideXml(xml).body).toBe(
      'Avant\n\n| Lot | Statut |\n| --- | --- |\n| M6 | OK |\n\nAprès',
    )
  })

  it('ne garde que l’espace réservé « body » des notes', () => {
    const xml = slide(
      shape('sldImg', []) + shape('body', ['Insister sur le budget']) + shape('sldNum', ['2']),
    )
    expect(parseNotesXml(xml)).toBe('Insister sur le budget')
  })

  it('suit l’ordre du diaporama, signale les diapositives masquées et ajoute les notes', () => {
    const pptx = buildZip({
      'ppt/presentation.xml':
        '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId3"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>',
      'ppt/_rels/presentation.xml.rels': rels([
        ['rId2', SLIDE_TYPE, 'slides/slide1.xml'],
        ['rId3', SLIDE_TYPE, 'slides/slide2.xml'],
      ]),
      'ppt/slides/slide1.xml': slide(shape('title', ['Annexe']), 'show="0"'),
      'ppt/slides/slide2.xml': slide(
        shape('ctrTitle', ['Comité projet']) + shape(null, ['Ordre du jour']),
      ),
      'ppt/slides/_rels/slide2.xml.rels': rels([
        ['rId1', NOTES_TYPE, '../notesSlides/notesSlide1.xml'],
      ]),
      'ppt/notesSlides/notesSlide1.xml': slide(shape('body', ['Rappeler la date de MEP'])),
    })

    expect(parsePptxBytes(pptx)).toBe(
      [
        '## Diapositive 1 — Comité projet',
        'Ordre du jour',
        '**Notes de l’orateur**',
        'Rappeler la date de MEP',
        '## Diapositive 2 (masquée) — Annexe',
      ].join('\n\n'),
    )
  })

  it('refuse une archive sans ppt/presentation.xml', () => {
    expect(() => parsePptxBytes(buildZip({ 'word/document.xml': '<w:document/>' }))).toThrow(
      /presentation\.xml introuvable/,
    )
  })

  it('importe un .pptx comme document avec sa copie locale', async () => {
    const pptx = buildZip({
      'ppt/presentation.xml': '<p:presentation/>',
      'ppt/slides/slide10.xml': slide(shape('title', ['Dixième'])),
      'ppt/slides/slide2.xml': slide(shape('title', ['Deuxième'])),
    })
    const res = await parseIngestedPayload({
      kind: 'parse-file',
      fileName: 'Comité.pptx',
      mimeType: '',
      bytes: pptx,
    })
    expect(res.kind).toBe('document')
    expect(res.title).toBe('Comité')
    // Sans `sldIdLst`, ordre numérique des fichiers (2 avant 10).
    expect(res.rawText).toBe('## Diapositive 1 — Deuxième\n\n## Diapositive 2 — Dixième')
    expect(res.attachments[0]?.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    )
    expect(res.attachments[0]?.extractedText).toContain('Dixième')
  })
})
