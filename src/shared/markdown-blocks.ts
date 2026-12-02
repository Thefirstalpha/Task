/**
 * Représentation en blocs structurés et conversion bidirectionnelle avec le Markdown (GFM).
 * Permet d'offrir un éditeur visuel riche avec bascule sans perte vers/depuis le Markdown,
 * sans aucun rendu HTML brut ni `dangerouslySetInnerHTML`.
 */

export type MarkdownBlock =
  | { id: string; type: 'heading'; level: 1 | 2 | 3; text: string }
  | { id: string; type: 'paragraph'; text: string }
  | { id: string; type: 'bullet'; text: string }
  | { id: string; type: 'numbered'; text: string }
  | { id: string; type: 'todo'; checked: boolean; text: string }
  | { id: string; type: 'quote'; text: string }
  | { id: string; type: 'code'; language: string; text: string }
  | { id: string; type: 'divider' }

export type InlineRun =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'italic'; value: string }
  | { kind: 'link'; value: string; href: string }
  | { kind: 'code'; value: string }

function makeIdFactory(): () => string {
  let seq = 0
  return () => {
    seq += 1
    return `b-${seq}`
  }
}

export function parseMarkdownToBlocks(markdown: string): MarkdownBlock[] {
  const nextId = makeIdFactory()
  const normalized = markdown.replace(/\r\n?/g, '\n')
  if (normalized.trim() === '' && normalized.length === 0) {
    return [{ id: nextId(), type: 'paragraph', text: '' }]
  }

  const lines = normalized.split('\n')
  const blocks: MarkdownBlock[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index] ?? ''

    // Bloc de code clôturé ```lang
    const fenceMatch = /^```([^\s`]*)\s*$/.exec(line)
    if (fenceMatch) {
      const language = fenceMatch[1] ?? ''
      const codeLines: string[] = []
      index += 1
      while (index < lines.length && !/^```\s*$/.test(lines[index] ?? '')) {
        codeLines.push(lines[index] ?? '')
        index += 1
      }
      if (index < lines.length) index += 1
      blocks.push({ id: nextId(), type: 'code', language, text: codeLines.join('\n') })
      continue
    }

    // Ligne vide séparatrice : ignorée entre blocs, ou paragraphe vide si isolée
    if (line.trim() === '') {
      index += 1
      continue
    }

    // Séparateur ---
    if (/^(?:---+|___+|\*\*\*+)\s*$/.test(line.trim())) {
      blocks.push({ id: nextId(), type: 'divider' })
      index += 1
      continue
    }

    // Titre H1-H3
    const headingMatch = /^(#{1,3})\s+(.*)$/.exec(line)
    if (headingMatch) {
      const level = headingMatch[1]?.length as 1 | 2 | 3
      blocks.push({ id: nextId(), type: 'heading', level, text: headingMatch[2] ?? '' })
      index += 1
      continue
    }

    // Case à cocher - [ ] ou - [x]
    const todoMatch = /^[-*]\s+\[([ xX])\]\s?(.*)$/.exec(line)
    if (todoMatch) {
      blocks.push({
        id: nextId(),
        type: 'todo',
        checked: (todoMatch[1] ?? '').toLowerCase() === 'x',
        text: todoMatch[2] ?? '',
      })
      index += 1
      continue
    }

    // Liste à puces
    const bulletMatch = /^[-*+]\s+(.*)$/.exec(line)
    if (bulletMatch) {
      blocks.push({ id: nextId(), type: 'bullet', text: bulletMatch[1] ?? '' })
      index += 1
      continue
    }

    // Liste numérotée
    const numberedMatch = /^\d+\.\s+(.*)$/.exec(line)
    if (numberedMatch) {
      blocks.push({ id: nextId(), type: 'numbered', text: numberedMatch[1] ?? '' })
      index += 1
      continue
    }

    // Citation >
    const quoteMatch = /^>\s?(.*)$/.exec(line)
    if (quoteMatch) {
      blocks.push({ id: nextId(), type: 'quote', text: quoteMatch[1] ?? '' })
      index += 1
      continue
    }

    // Paragraphe (une ligne ou lignes contiguës simples)
    blocks.push({ id: nextId(), type: 'paragraph', text: line })
    index += 1
  }

  return blocks.length > 0 ? blocks : [{ id: nextId(), type: 'paragraph', text: '' }]
}

export function serializeBlocksToMarkdown(blocks: readonly MarkdownBlock[]): string {
  const lines: string[] = []
  let numberedCounter = 0

  blocks.forEach((block, idx) => {
    const previous = idx > 0 ? blocks[idx - 1] : undefined
    if (block.type === 'numbered') {
      numberedCounter = previous?.type === 'numbered' ? numberedCounter + 1 : 1
    } else {
      numberedCounter = 0
    }

    // Espacer proprement entre blocs hétérogènes, tout en gardant les listes groupées
    const sameList =
      (block.type === 'bullet' && previous?.type === 'bullet') ||
      (block.type === 'numbered' && previous?.type === 'numbered') ||
      (block.type === 'todo' && previous?.type === 'todo')
    if (idx > 0 && !sameList) {
      lines.push('')
    }

    switch (block.type) {
      case 'heading':
        lines.push(`${'#'.repeat(block.level)} ${block.text}`)
        break
      case 'paragraph':
        lines.push(block.text)
        break
      case 'bullet':
        lines.push(`- ${block.text}`)
        break
      case 'numbered':
        lines.push(`${numberedCounter}. ${block.text}`)
        break
      case 'todo':
        lines.push(`- [${block.checked ? 'x' : ' '}] ${block.text}`)
        break
      case 'quote':
        lines.push(`> ${block.text}`)
        break
      case 'code':
        lines.push(`\`\`\`${block.language}`, block.text, '```')
        break
      case 'divider':
        lines.push('---')
        break
    }
  })

  return lines.join('\n')
}

/**
 * Segments inline reconnus, par ordre de priorité à position égale :
 * 1. `` `code` `` · 2-3. `[libellé](url)` / `[libellé](<url>)` (un niveau de parenthèses
 * admis dans l'URL) · 4. `<url>` · 5. URL nue (lien automatique GFM) · 6. `**gras**` / `*italique*`.
 */
const INLINE_PATTERN =
  /(`[^`]+`)|\[([^\]\n]+)\]\(<?(https?:\/\/[^\s()<>]+(?:\([^\s()<>]*\)[^\s()<>]*)*)>?\)|<(https?:\/\/[^\s<>]+)>|(https?:\/\/[^\s<>]+)|(\*\*[^*]+\*\*|\*[^*]+\*)/g
/** Ponctuation finale exclue d'une URL nue (« voir https://exemple.fr. »). */
const TRAILING_PUNCTUATION = /[.,;:!?'"»)]+$/

function inlinePattern(): RegExp {
  return new RegExp(INLINE_PATTERN.source, 'g')
}

/**
 * Découpe une ligne en segments typés (`**gras**`, `*italique*`, `` `code` ``, `[lien](url)`,
 * URL nue) pour rendu JSX sûr.
 */
export function parseInlineRuns(text: string): InlineRun[] {
  if (!text) return []
  const runs: InlineRun[] = []
  const pattern = inlinePattern()
  let lastIndex = 0
  let match: RegExpExecArray | null

  const pushText = (value: string) => {
    if (!value) return
    const previous = runs[runs.length - 1]
    if (previous?.kind === 'text') previous.value += value
    else runs.push({ kind: 'text', value })
  }

  while ((match = pattern.exec(text)) !== null) {
    pushText(text.slice(lastIndex, match.index))
    const [token, code, label, href, angleUrl, bareUrl, emphasis] = match
    let consumed = token
    if (code) {
      runs.push({ kind: 'code', value: code.slice(1, -1) })
    } else if (label && href) {
      runs.push({ kind: 'link', value: label, href })
    } else if (angleUrl) {
      runs.push({ kind: 'link', value: angleUrl, href: angleUrl })
    } else if (bareUrl) {
      const url = bareUrl.replace(TRAILING_PUNCTUATION, '')
      consumed = url
      runs.push({ kind: 'link', value: url, href: url })
    } else if (emphasis?.startsWith('**')) {
      runs.push({ kind: 'bold', value: emphasis.slice(2, -2) })
    } else if (emphasis) {
      runs.push({ kind: 'italic', value: emphasis.slice(1, -1) })
    }
    lastIndex = match.index + consumed.length
    pattern.lastIndex = lastIndex
  }

  pushText(text.slice(lastIndex))
  return runs
}

/** Extrait un titre propre depuis une ligne d'action / case à cocher d'une note. */
export function plainTextFromInline(text: string): string {
  return parseInlineRuns(text)
    .map((run) => run.value)
    .join('')
    .trim()
}

/** Convertit un document Markdown en aperçu texte brut lisible (sans marqueurs `#`, `**`, `-`, etc.). */
export function markdownToPlainText(markdown: string): string {
  if (!markdown.trim()) return ''
  const parts: string[] = []
  for (const block of parseMarkdownToBlocks(markdown)) {
    if (block.type === 'divider') continue
    const text = plainTextFromInline(block.text)
    if (text) parts.push(text)
  }
  return parts.join(' · ')
}
