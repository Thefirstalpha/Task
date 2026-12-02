/**
 * Classeurs `.xlsx` et fichiers `.csv` → tableaux Markdown (une section par feuille).
 * Lecture XML sans parser externe, avec les mêmes bornes anti-zip-bomb que `.docx`.
 */
import { MAX_INGESTION_BYTES } from '@shared/ingestion/model'
import { extractZipEntryText, readZipDirectory } from './docx'
import { decodeHtmlEntities } from './html-sanitize'
import { gridToMarkdownTable, MAX_TABLE_COLUMNS, MAX_TABLE_ROWS } from './markdown-table'

const MAX_SHEETS = 20

/** Index de colonne Excel : « A » → 0, « AA » → 26. */
export function columnIndex(letters: string): number {
  let index = 0
  for (const char of letters.toUpperCase()) {
    index = index * 26 + (char.charCodeAt(0) - 64)
  }
  return index - 1
}

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(tag)
  return match?.[1] ?? null
}

function textOf(xml: string): string {
  return [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)]
    .map((m) => decodeHtmlEntities(m[1] ?? ''))
    .join('')
}

/** Table de chaînes partagées (`xl/sharedStrings.xml`). */
export function parseSharedStrings(xml: string): string[] {
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1] ?? ''))
}

/** Grille d'une feuille : les cellules sont placées selon leur référence (« B3 »). */
export function parseSheetGrid(xml: string, shared: readonly string[]): string[][] {
  const grid: string[][] = []
  for (const cell of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = cell[1] ?? ''
    const body = cell[2] ?? ''
    const ref = attribute(attrs, 'r')
    if (!ref) continue
    const row = Number(/\d+/.exec(ref)?.[0] ?? '0') - 1
    const col = columnIndex(/[A-Za-z]+/.exec(ref)?.[0] ?? '')
    if (row < 0 || col < 0 || row >= MAX_TABLE_ROWS || col >= MAX_TABLE_COLUMNS) continue

    const type = attribute(attrs, 't')
    const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? ''
    const value =
      type === 'inlineStr'
        ? textOf(body)
        : type === 's'
          ? (shared[Number(raw)] ?? '')
          : type === 'b'
            ? raw === '1'
              ? 'VRAI'
              : 'FAUX'
            : decodeHtmlEntities(raw)

    grid[row] ??= []
    grid[row][col] = value
  }
  // Les lignes et colonnes absentes deviennent des cases vides.
  return Array.from(grid, (cells) => Array.from(cells ?? [], (cell) => cell ?? ''))
}

/** Classeur `.xlsx` → une section Markdown par feuille, dans l'ordre du classeur. */
export function parseXlsxBytes(bytes: Uint8Array): string {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_INGESTION_BYTES) {
    throw new Error('Classeur Excel hors limites')
  }
  const buf = Buffer.from(bytes)
  const entries = readZipDirectory(buf)
  const read = (name: string) => {
    const entry = entries.find((e) => e.name === name)
    return entry ? (extractZipEntryText(buf, entry) ?? '') : ''
  }

  const workbook = read('xl/workbook.xml')
  const rels = read('xl/_rels/workbook.xml.rels')
  if (!workbook) throw new Error('Classeur Excel invalide (xl/workbook.xml introuvable)')

  const targets = new Map<string, string>()
  for (const rel of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attribute(rel[0], 'Id')
    const target = attribute(rel[0], 'Target')
    if (id && target) targets.set(id, target.replace(/^\/?(xl\/)?/, 'xl/'))
  }
  const shared = parseSharedStrings(read('xl/sharedStrings.xml'))

  const sections: string[] = []
  for (const sheet of [...workbook.matchAll(/<sheet\b[^>]*>/g)].slice(0, MAX_SHEETS)) {
    const name = decodeHtmlEntities(attribute(sheet[0], 'name') ?? 'Feuille')
    const rid = attribute(sheet[0], 'r:id')
    const path = rid ? targets.get(rid) : undefined
    if (!path) continue
    const table = gridToMarkdownTable(parseSheetGrid(read(path), shared))
    if (table) sections.push(`## ${name}\n\n${table}`)
  }
  return sections.join('\n\n')
}

/** Séparateur CSV : le point-virgule (Excel français) ou la virgule, selon la première ligne. */
function detectSeparator(firstLine: string): string {
  const semicolons = (firstLine.match(/;/g) ?? []).length
  const commas = (firstLine.match(/,/g) ?? []).length
  return semicolons >= commas ? ';' : ','
}

/** Lecteur CSV RFC 4180 : guillemets doublés, retours à la ligne dans les champs. */
export function parseCsvGrid(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const separator = detectSeparator(clean.split('\n', 1)[0] ?? '')
  const grid: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const char = clean[i] ?? ''
    if (quoted) {
      if (char === '"' && clean[i + 1] === '"') {
        field += '"'
        i++
      } else if (char === '"') {
        quoted = false
      } else {
        field += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === separator) {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      grid.push(row)
      row = []
      field = ''
    } else {
      field += char
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    grid.push(row)
  }
  return grid
}

/** Fichier `.csv` → tableau Markdown. */
export function parseCsvBytes(bytes: Uint8Array): string {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_INGESTION_BYTES) {
    throw new Error('Fichier CSV hors limites')
  }
  return gridToMarkdownTable(parseCsvGrid(new TextDecoder('utf-8').decode(bytes)))
}
