/**
 * Construction d'un tableau Markdown à partir d'une grille de cellules déjà en texte. Sert au
 * collage HTML (Excel, Word, pages web), aux feuilles `.xlsx` et aux fichiers `.csv`.
 */

export const MAX_TABLE_ROWS = 5_000
export const MAX_TABLE_COLUMNS = 100

/** Texte d'une cellule : une seule ligne, barres verticales échappées. */
export function markdownCell(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim()
}

/**
 * Grille → Markdown. La première ligne non vide sert d'en-tête ; les lignes vides sont retirées ;
 * les lignes courtes sont complétées. Renvoie une chaîne vide si la grille n'a aucun contenu.
 */
export function gridToMarkdownTable(grid: readonly (readonly string[])[]): string {
  const rows = grid
    .map((cells) => cells.map(markdownCell))
    .filter((cells) => cells.some((cell) => cell !== ''))
    .slice(0, MAX_TABLE_ROWS)
  if (rows.length === 0) return ''

  const columns = Math.min(MAX_TABLE_COLUMNS, Math.max(...rows.map((cells) => cells.length)))
  const pad = (cells: readonly string[]) =>
    Array.from({ length: columns }, (_, i) => cells[i] ?? '')
  const [header = [], ...body] = rows.map(pad)
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`
  return [line(header), line(Array<string>(columns).fill('---')), ...body.map(line)].join('\n')
}
