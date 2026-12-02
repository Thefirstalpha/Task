import type { SourceKind } from '@shared/ingestion/model'
import { htmlTableToMarkdown } from './html-table'

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  laquo: '«',
  raquo: '»',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  euro: '€',
  copy: '©',
  reg: '®',
  eacute: 'é',
  egrave: 'è',
  ecirc: 'ê',
  euml: 'ë',
  agrave: 'à',
  acirc: 'â',
  ccedil: 'ç',
  icirc: 'î',
  iuml: 'ï',
  ocirc: 'ô',
  ugrave: 'ù',
  ucirc: 'û',
  uuml: 'ü',
  Eacute: 'É',
  Egrave: 'È',
  Ecirc: 'Ê',
  Agrave: 'À',
  Ccedil: 'Ç',
}

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z0-9]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full
    }
    return NAMED_ENTITIES[entity] ?? full
  })
}

/**
 * Convertit du HTML (corps d'e-mail, copier-coller Teams/Web) en texte structuré sûr,
 * sans aucun parseur DOM actif ni exécution de scripts.
 */
export function htmlToStructuredText(html: string): string {
  const withoutDangerous = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|head|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    // Tableaux convertis avant tout autre traitement, pour garder les colonnes.
    .replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_m, inner: string) => {
      const markdown = htmlTableToMarkdown(inner)
      return markdown ? `\n\n${markdown}\n\n` : '\n'
    })

  const withBreaks = withoutDangerous
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|blockquote|tr|table|ul|ol)>/gi, '\n')
    .replace(/<\/h([1-6])>/gi, '\n')
    .replace(/<h([1-6])\b[^>]*>/gi, (_m, level: string) => `\n${'#'.repeat(Number(level))} `)
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<td\b[^>]*>|<th\b[^>]*>/gi, ' ')
    .replace(/<hr\s*\/?>/gi, '\n---\n')

  const stripped = withBreaks.replace(/<[^>]*>/g, '')
  const decoded = decodeHtmlEntities(stripped)
  return decoded
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function detectSourceKindFromText(text: string): SourceKind {
  const head = text.slice(0, 1_500)
  const hasFrom = /^(from|de|expéditeur)\s*:/im.test(head)
  const hasSubject = /^(subject|objet|sujet)\s*:/im.test(head)
  if (hasFrom && hasSubject) return 'email'

  const hasTeamsTimestamp =
    /\[\d{1,2}[:h]\d{2}\]/m.test(head) ||
    /^.{2,50}\s+\d{1,2}:\d{2}(\s|$)/m.test(head) ||
    /\bmicrosoft teams\b/i.test(head)
  if (hasTeamsTimestamp) return 'teams'

  if (/\b(compte[- ]rendu|réunion|ordre du jour|participants)\s*:/i.test(head)) {
    return 'meeting'
  }
  return 'clipboard'
}

export function deriveTitleFromText(text: string, fallback: string): string {
  for (const rawLine of text.split(/\r?\n/)) {
    const cleaned = rawLine.replace(/^#+\s*/, '').trim()
    if (!cleaned) continue
    const subjectMatch = /^(?:subject|objet|sujet)\s*:\s*(.+)$/i.exec(cleaned)
    const candidate = (subjectMatch?.[1] ?? cleaned).trim()
    if (candidate) {
      return candidate.length > 140 ? `${candidate.slice(0, 137)}…` : candidate
    }
  }
  return fallback
}
