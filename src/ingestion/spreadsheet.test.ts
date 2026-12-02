import { describe, expect, it } from 'vitest'
import {
  parseCsvBytes,
  parseCsvGrid,
  parseSheetGrid,
  parseSharedStrings,
  parseXlsxBytes,
  columnIndex,
} from './spreadsheet'

const enc = (s: string) => new TextEncoder().encode(s)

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
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 8) // méthode 0 : stockée
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    parts.push(local, nameBuf, data)

    const dir = Buffer.alloc(46)
    dir.writeUInt32LE(0x02014b50, 0)
    dir.writeUInt16LE(0, 10)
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

describe('tableurs : .csv', () => {
  it('lit un CSV français (point-virgule), guillemets et retours à la ligne compris', () => {
    const csv = 'Système;Rôle;Note\n"Palominow";"Outil ITSM";"Ligne 1\nligne 2"\n'
    expect(parseCsvGrid(csv)[1]).toEqual(['Palominow', 'Outil ITSM', 'Ligne 1\nligne 2'])
    expect(parseCsvBytes(enc(csv))).toContain('| Palominow | Outil ITSM | Ligne 1 ligne 2 |')
  })

  it('détecte la virgule comme séparateur quand elle domine', () => {
    expect(parseCsvGrid('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })

  it('gère les guillemets doublés et le BOM', () => {
    expect(parseCsvGrid('\uFEFF"dit ""oui""";2')[0]).toEqual(['dit "oui"', '2'])
  })
})

describe('tableurs : .xlsx', () => {
  it('convertit les feuilles en tableaux avec chaînes partagées, nombres et booléens', () => {
    const xlsx = buildZip({
      'xl/workbook.xml':
        '<workbook><sheets><sheet name="Systèmes" sheetId="1" r:id="rId1"/><sheet name="Vide" sheetId="2" r:id="rId2"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':
        '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
      'xl/sharedStrings.xml':
        '<sst><si><t>Système</t></si><si><t>Rôle</t></si><si><t>Palominow &amp; co</t></si><si><t>Outil ITSM</t></si></sst>',
      'xl/worksheets/sheet1.xml':
        '<worksheet><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c><c r="C2" t="n"><v>42</v></c></row>' +
        '<row r="3"><c r="A3" t="inlineStr"><is><t>En ligne</t></is></c><c r="C3" t="b"><v>1</v></c></row>' +
        '</sheetData></worksheet>',
      'xl/worksheets/sheet2.xml': '<worksheet><sheetData/></worksheet>',
    })
    const md = parseXlsxBytes(xlsx)
    expect(md).toContain('## Systèmes')
    expect(md).toContain('| Système | Rôle |  |')
    expect(md).toContain('| Palominow & co | Outil ITSM | 42 |')
    expect(md).toContain('| En ligne |  | VRAI |')
    expect(md).not.toContain('## Vide')
  })

  it('refuse une archive qui n’est pas un classeur', () => {
    expect(() => parseXlsxBytes(buildZip({ 'autre.txt': 'x' }))).toThrow()
  })
})

describe('références de cellules', () => {
  it('convertit les lettres de colonne', () => {
    expect(columnIndex('A')).toBe(0)
    expect(columnIndex('Z')).toBe(25)
    expect(columnIndex('AA')).toBe(26)
  })

  it('lit les chaînes partagées et place les cellules par référence', () => {
    expect(parseSharedStrings('<sst><si><t>a</t><t>b</t></si></sst>')).toEqual(['ab'])
    expect(parseSheetGrid('<c r="B2" t="s"><v>0</v></c>', ['x'])).toEqual([[], ['', 'x']])
  })
})
