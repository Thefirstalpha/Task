import { z } from 'zod'
import { isValidIsoDate } from '../dates'
import { parseMarkdownTable, parseMarkdownToBlocks } from '../markdown-blocks'

/**
 * Fiche d'extraction structurée d'une source (ADR-025, ADR-026). Toujours présente : une extraction
 * locale (tableaux, auteur, participants, date) est faite dès l'import, puis enrichie par l'IA
 * (type de document, éléments typés, personnes, dates) lors d'une analyse ou à la demande.
 */

export const SOURCE_DOC_TYPES = [
  'email',
  'meeting_minutes',
  'backlog',
  'specification',
  'report',
  'planning',
  'discussion',
  'other',
] as const
export type SourceDocType = (typeof SOURCE_DOC_TYPES)[number]

export const EXTRACT_ITEM_KINDS = [
  'feature',
  'requirement',
  'decision',
  'action',
  'milestone',
  'risk',
  'question',
  'fact',
] as const
export type ExtractItemKind = (typeof EXTRACT_ITEM_KINDS)[number]

export const EXTRACT_ENTITY_KINDS = ['person', 'organization', 'system', 'other'] as const
export type ExtractEntityKind = (typeof EXTRACT_ENTITY_KINDS)[number]

export const EXTRACT_LIMITS = {
  maxTables: 30,
  maxColumns: 40,
  maxRows: 2_000,
  maxCellChars: 2_000,
  maxItems: 300,
  maxAttributes: 30,
  maxEntities: 100,
  maxDates: 100,
  maxExcerptChars: 600,
} as const

export type ExtractAttributeValue = string | number | boolean

export interface SourceExtractTable {
  key: string
  /** Emplacement du tableau : `Corps` ou nom de la pièce jointe. */
  origin: string
  /** Titre de section qui précède le tableau (nom de feuille Excel, intertitre…), sinon vide. */
  title: string
  columns: string[]
  rows: string[][]
  /** Ce que représente chaque ligne (fonctionnalité, jalon…), renseigné par l'IA. */
  rowKind: ExtractItemKind | null
  description: string
}

export interface SourceExtractItem {
  key: string
  kind: ExtractItemKind
  title: string
  details: string
  attributes: Record<string, ExtractAttributeValue>
  /** Citation exacte de la source qui justifie l'élément (traçabilité). */
  excerpt: string
}

export interface SourceExtractEntity {
  name: string
  kind: ExtractEntityKind
  role: string
}

export interface SourceExtractDate {
  date: string
  label: string
  excerpt: string
}

export interface SourceExtract {
  docType: SourceDocType
  summary: string
  tables: SourceExtractTable[]
  items: SourceExtractItem[]
  entities: SourceExtractEntity[]
  dates: SourceExtractDate[]
  /** Modèle IA ayant enrichi la fiche ; vide pour une extraction locale seule. */
  model: string
  generatedAt: string
  /** Vrai dès que l'utilisateur a corrigé la fiche. */
  editedByUser: boolean
}

const keySchema = z.string().trim().min(1).max(40)
const shortText = (max: number) => z.string().max(max)

export const sourceExtractSchema = z.strictObject({
  docType: z.enum(SOURCE_DOC_TYPES),
  summary: shortText(4_000),
  tables: z
    .array(
      z.strictObject({
        key: keySchema,
        origin: shortText(255),
        title: shortText(200),
        columns: z.array(shortText(EXTRACT_LIMITS.maxCellChars)).max(EXTRACT_LIMITS.maxColumns),
        rows: z
          .array(z.array(shortText(EXTRACT_LIMITS.maxCellChars)).max(EXTRACT_LIMITS.maxColumns))
          .max(EXTRACT_LIMITS.maxRows),
        rowKind: z.enum(EXTRACT_ITEM_KINDS).nullable(),
        description: shortText(1_000),
      }),
    )
    .max(EXTRACT_LIMITS.maxTables),
  items: z
    .array(
      z.strictObject({
        key: keySchema,
        kind: z.enum(EXTRACT_ITEM_KINDS),
        title: z.string().trim().min(1).max(300),
        details: shortText(4_000),
        attributes: z
          .record(
            z.string().trim().min(1).max(80),
            z.union([shortText(1_000), z.number().finite(), z.boolean()]),
          )
          .refine((value) => Object.keys(value).length <= EXTRACT_LIMITS.maxAttributes),
        excerpt: shortText(EXTRACT_LIMITS.maxExcerptChars),
      }),
    )
    .max(EXTRACT_LIMITS.maxItems),
  entities: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(160),
        kind: z.enum(EXTRACT_ENTITY_KINDS),
        role: shortText(200),
      }),
    )
    .max(EXTRACT_LIMITS.maxEntities),
  dates: z
    .array(
      z.strictObject({
        date: z.string().refine(isValidIsoDate),
        label: shortText(300),
        excerpt: shortText(EXTRACT_LIMITS.maxExcerptChars),
      }),
    )
    .max(EXTRACT_LIMITS.maxDates),
  model: shortText(100),
  generatedAt: shortText(40),
  editedByUser: z.boolean(),
})

export interface ExtractSourceInput {
  kind: string
  senderOrAuthor: string
  participants: string[]
  occurredAt: string
  rawText: string
  attachments: Array<{ filename: string; extractedText: string }>
}

const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max) : text)

/** Repère les tableaux Markdown (GFM) du corps et des pièces jointes, sans IA. */
export function extractLocalTables(input: ExtractSourceInput): SourceExtractTable[] {
  const documents = [
    { origin: 'Corps', text: input.rawText },
    ...input.attachments.map((attachment) => ({
      origin: attachment.filename,
      text: attachment.extractedText,
    })),
  ]
  const tables: SourceExtractTable[] = []
  for (const document of documents) {
    if (!document.text.includes('|')) continue
    let heading = ''
    for (const block of parseMarkdownToBlocks(document.text)) {
      if (block.type === 'heading') heading = block.text.trim()
      if (block.type !== 'table') continue
      if (tables.length >= EXTRACT_LIMITS.maxTables) return tables
      const table = parseMarkdownTable(block.text)
      const columns = table.header.slice(0, EXTRACT_LIMITS.maxColumns)
      const rows = table.rows
        .filter((row) => row.some((cell) => cell.trim() !== ''))
        .slice(0, EXTRACT_LIMITS.maxRows)
        .map((row) =>
          row
            .slice(0, EXTRACT_LIMITS.maxColumns)
            .map((cell) => clip(cell, EXTRACT_LIMITS.maxCellChars)),
        )
      tables.push({
        key: `t${tables.length + 1}`,
        origin: clip(document.origin, 255),
        title: clip(heading, 200),
        columns: columns.map((cell) => clip(cell, EXTRACT_LIMITS.maxCellChars)),
        rows,
        rowKind: null,
        description: '',
      })
    }
  }
  return tables
}

function docTypeFromKind(kind: string): SourceDocType {
  if (kind === 'email') return 'email'
  if (kind === 'meeting') return 'meeting_minutes'
  if (kind === 'teams') return 'discussion'
  return 'other'
}

/** Personnes connues d'après les métadonnées de la source (auteur, participants), sans doublon. */
export function localEntities(input: ExtractSourceInput): SourceExtractEntity[] {
  const entities: SourceExtractEntity[] = []
  const seen = new Set<string>()
  const add = (name: string, role: string) => {
    const trimmed = clip(name.trim(), 160)
    const key = trimmed.toLowerCase()
    if (!trimmed || seen.has(key) || entities.length >= EXTRACT_LIMITS.maxEntities) return
    seen.add(key)
    entities.push({ name: trimmed, kind: 'person', role })
  }
  add(input.senderOrAuthor, 'Auteur')
  for (const participant of input.participants) add(participant, 'Participant')
  return entities
}

/** Fiche minimale, calculée localement à l'import (aucun appel IA). */
export function buildLocalExtract(input: ExtractSourceInput, generatedAt: string): SourceExtract {
  return {
    docType: docTypeFromKind(input.kind),
    summary: '',
    tables: extractLocalTables(input),
    items: [],
    entities: localEntities(input),
    dates: isValidIsoDate(input.occurredAt)
      ? [{ date: input.occurredAt, label: 'Date de la source', excerpt: '' }]
      : [],
    model: '',
    generatedAt,
    editedByUser: false,
  }
}
