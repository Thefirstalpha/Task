/**
 * Tableau HTML (copie depuis Excel, Word ou une page web) → tableau Markdown, pour garder les
 * colonnes là où le texte aplati les perdait. Les cellules gardent leur entité HTML : le décodage
 * global passe ensuite, comme pour le reste du texte. Les cellules fusionnées sont traitées comme
 * des cellules simples.
 */
import { gridToMarkdownTable } from './markdown-table'

const ROW_PATTERN = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi
const CELL_PATTERN = /<(td|th)\b[^>]*>([\s\S]*?)<\/\1>/gi

function cellHtmlToText(html: string): string {
  return html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')
}

/** Contenu intérieur d'un `<table>` (sans la balise) → Markdown, ou chaîne vide si aucune ligne. */
export function htmlTableToMarkdown(tableInner: string): string {
  const grid = [...tableInner.matchAll(ROW_PATTERN)].map((row) =>
    [...(row[1] ?? '').matchAll(CELL_PATTERN)].map((cell) => cellHtmlToText(cell[2] ?? '')),
  )
  return gridToMarkdownTable(grid)
}
