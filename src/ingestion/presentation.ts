/**
 * Présentations PowerPoint `.pptx` → texte Markdown (une section par diapositive, notes de
 * l'orateur comprises). Lecture XML sans parser externe, avec les bornes anti-zip-bomb de `.docx`.
 */
import { MAX_INGESTION_BYTES } from '@shared/ingestion/model'
import { extractZipEntryText, readZipDirectory } from './docx'
import { decodeHtmlEntities } from './html-sanitize'
import { gridToMarkdownTable } from './markdown-table'

const MAX_SLIDES = 500

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(tag)
  return match?.[1] ?? null
}

/** Chemin d'une cible de relation, résolu depuis le dossier de la pièce (« ../notesSlides/x.xml »). */
export function resolvePartPath(baseDir: string, target: string): string {
  const segments = target.startsWith('/') ? [] : baseDir.split('/').filter(Boolean)
  for (const part of target.split('/')) {
    if (part === '..') segments.pop()
    else if (part && part !== '.') segments.push(part)
  }
  return segments.join('/')
}

/** Relations d'une pièce : identifiant → { cible résolue, type }. */
function parseRelationships(
  xml: string,
  baseDir: string,
): Map<string, { target: string; type: string }> {
  const rels = new Map<string, { target: string; type: string }>()
  for (const rel of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attribute(rel[0], 'Id')
    const target = attribute(rel[0], 'Target')
    if (!id || !target || attribute(rel[0], 'TargetMode') === 'External') continue
    rels.set(id, {
      target: resolvePartPath(baseDir, target),
      type: attribute(rel[0], 'Type') ?? '',
    })
  }
  return rels
}

/** Paragraphes DrawingML (`<a:p>`) → lignes de texte ; les champs (numéro, date) sont ignorés. */
function paragraphsText(xml: string): string[] {
  const lines: string[] = []
  const withoutFields = xml.replace(/<a:fld\b[\s\S]*?<\/a:fld>/g, '')
  for (const para of withoutFields.split(/<\/a:p>/)) {
    let text = ''
    for (const token of para.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/>/g)) {
      text += token[1] === undefined ? '\n' : decodeHtmlEntities(token[1])
    }
    const cleaned = text.replace(/[ \t]+\n/g, '\n').trim()
    if (cleaned) lines.push(cleaned)
  }
  return lines
}

/** Tableau DrawingML (`<a:tbl>`) → tableau Markdown. */
function tableToMarkdown(xml: string): string {
  const grid = [...xml.matchAll(/<a:tr\b[\s\S]*?<\/a:tr>/g)].map((row) =>
    [...row[0].matchAll(/<a:tc\b[\s\S]*?<\/a:tc>/g)].map((cell) =>
      paragraphsText(cell[0]).join(' '),
    ),
  )
  return gridToMarkdownTable(grid)
}

/** Contenu d'un arbre de formes : paragraphes et tableaux dans l'ordre du document. */
function shapeTreeText(xml: string): string {
  const blocks: string[] = []
  let cursor = 0
  for (const table of xml.matchAll(/<a:tbl\b[\s\S]*?<\/a:tbl>/g)) {
    const before = paragraphsText(xml.slice(cursor, table.index)).join('\n')
    if (before) blocks.push(before)
    const markdown = tableToMarkdown(table[0])
    if (markdown) blocks.push(markdown)
    cursor = (table.index ?? 0) + table[0].length
  }
  const rest = paragraphsText(xml.slice(cursor)).join('\n')
  if (rest) blocks.push(rest)
  return blocks.join('\n\n')
}

/** Formes `<p:sp>` dont l'espace réservé a l'un des types donnés. */
function placeholderShapes(xml: string, types: readonly string[]): string[] {
  return [...xml.matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g)]
    .map((m) => m[0])
    .filter((shape) => {
      const ph = /<p:ph\b[^>]*>/.exec(shape)?.[0]
      return ph !== undefined && types.includes(attribute(ph, 'type') ?? '')
    })
}

/** Diapositive → titre (espace réservé de titre) et corps (le reste, tableaux compris). */
export function parseSlideXml(xml: string): { title: string; body: string; hidden: boolean } {
  const safeXml = xml.replace(/<!DOCTYPE[\s\S]*?>/gi, '')
  const hidden = attribute(/<p:sld\b[^>]*>/.exec(safeXml)?.[0] ?? '', 'show') === '0'
  const titleShapes = placeholderShapes(safeXml, ['title', 'ctrTitle'])
  const title = titleShapes.flatMap(paragraphsText).join(' ').replace(/\s+/g, ' ').trim()
  let rest = safeXml
  for (const shape of titleShapes) rest = rest.replace(shape, '')
  return { title, body: shapeTreeText(rest), hidden }
}

/** Page de notes → texte des notes de l'orateur (espace réservé « body » uniquement). */
export function parseNotesXml(xml: string): string {
  const safeXml = xml.replace(/<!DOCTYPE[\s\S]*?>/gi, '')
  return placeholderShapes(safeXml, ['body']).map(shapeTreeText).filter(Boolean).join('\n\n')
}

/** Présentation `.pptx` → une section Markdown par diapositive, dans l'ordre du diaporama. */
export function parsePptxBytes(bytes: Uint8Array): string {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_INGESTION_BYTES) {
    throw new Error('Présentation PowerPoint hors limites')
  }
  const buf = Buffer.from(bytes)
  const entries = readZipDirectory(buf)
  const read = (name: string) => {
    const entry = entries.find((e) => e.name === name)
    return entry ? (extractZipEntryText(buf, entry) ?? '') : ''
  }

  const presentation = read('ppt/presentation.xml')
  if (!presentation) {
    throw new Error('Présentation PowerPoint invalide (ppt/presentation.xml introuvable)')
  }
  const presentationRels = parseRelationships(read('ppt/_rels/presentation.xml.rels'), 'ppt')

  // Ordre du diaporama (`sldIdLst`) ; à défaut, ordre numérique des fichiers de diapositives.
  let slidePaths = [...presentation.matchAll(/<p:sldId\b[^>]*>/g)]
    .map((m) => presentationRels.get(attribute(m[0], 'r:id') ?? '')?.target)
    .filter((path): path is string => path !== undefined)
  if (slidePaths.length === 0) {
    slidePaths = entries
      .map((e) => e.name)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => Number(/\d+/.exec(a)?.[0]) - Number(/\d+/.exec(b)?.[0]))
  }

  const sections: string[] = []
  for (const [index, path] of slidePaths.slice(0, MAX_SLIDES).entries()) {
    const xml = read(path)
    if (!xml) continue
    const { title, body, hidden } = parseSlideXml(xml)

    const dir = path.slice(0, path.lastIndexOf('/'))
    const file = path.slice(path.lastIndexOf('/') + 1)
    const notesPath = [...parseRelationships(read(`${dir}/_rels/${file}.rels`), dir).values()].find(
      (rel) => rel.type.endsWith('/notesSlide'),
    )?.target
    const notes = notesPath ? parseNotesXml(read(notesPath)) : ''

    const heading = `## Diapositive ${index + 1}${hidden ? ' (masquée)' : ''}${title ? ` — ${title}` : ''}`
    const parts = [heading]
    if (body) parts.push(body)
    if (notes) parts.push(`**Notes de l’orateur**\n\n${notes}`)
    sections.push(parts.join('\n\n'))
  }
  return sections.join('\n\n')
}
