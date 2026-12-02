/**
 * Diff ligne à ligne minimal (plus longue sous-séquence commune), sans dépendance.
 * Sert à prévisualiser une modification de texte (ex. page de documentation proposée
 * par l'IA) à la manière d'un `git diff`.
 */

export type DiffLineKind = 'context' | 'added' | 'removed'

export interface DiffLine {
  kind: DiffLineKind
  text: string
  /** Numéro de ligne (1-based) dans le texte d'origine, absent pour un ajout. */
  oldLine?: number
  /** Numéro de ligne (1-based) dans le nouveau texte, absent pour une suppression. */
  newLine?: number
}

export interface DiffHunk {
  lines: DiffLine[]
}

export interface TextDiff {
  hunks: DiffHunk[]
  added: number
  removed: number
}

/** Au-delà de ce nombre de cellules, la table LCS est jugée trop coûteuse : remplacement en bloc. */
const MAX_LCS_CELLS = 4_000_000

function splitLines(text: string): string[] {
  if (text === '') return []
  return text.replace(/\r\n?/g, '\n').split('\n')
}

/** Calcule la liste complète des lignes (contexte, ajouts, suppressions). */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = splitLines(before)
  const b = splitLines(after)

  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++
  let suffix = 0
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++
  }

  const midA = a.slice(prefix, a.length - suffix)
  const midB = b.slice(prefix, b.length - suffix)
  const result: DiffLine[] = []
  let oldLine = 1
  let newLine = 1
  const pushContext = (text: string) => {
    result.push({ kind: 'context', text, oldLine: oldLine++, newLine: newLine++ })
  }
  const pushRemoved = (text: string) => {
    result.push({ kind: 'removed', text, oldLine: oldLine++ })
  }
  const pushAdded = (text: string) => {
    result.push({ kind: 'added', text, newLine: newLine++ })
  }

  for (let i = 0; i < prefix; i++) pushContext(a[i] as string)

  const n = midA.length
  const m = midB.length
  if (n > 0 && m > 0 && (n + 1) * (m + 1) <= MAX_LCS_CELLS) {
    // table[i][j] = longueur de la LCS de midA[i..] et midB[j..]
    const width = m + 1
    const table = new Uint32Array((n + 1) * width)
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        table[i * width + j] =
          midA[i] === midB[j]
            ? (table[(i + 1) * width + j + 1] as number) + 1
            : Math.max(table[(i + 1) * width + j] as number, table[i * width + j + 1] as number)
      }
    }
    let i = 0
    let j = 0
    while (i < n && j < m) {
      if (midA[i] === midB[j]) {
        pushContext(midA[i] as string)
        i++
        j++
      } else if ((table[(i + 1) * width + j] as number) >= (table[i * width + j + 1] as number)) {
        pushRemoved(midA[i] as string)
        i++
      } else {
        pushAdded(midB[j] as string)
        j++
      }
    }
    while (i < n) pushRemoved(midA[i++] as string)
    while (j < m) pushAdded(midB[j++] as string)
  } else {
    for (const line of midA) pushRemoved(line)
    for (const line of midB) pushAdded(line)
  }

  for (let i = a.length - suffix; i < a.length; i++) pushContext(a[i] as string)
  return result
}

/**
 * Regroupe le diff en blocs (« hunks ») entourés de `context` lignes inchangées,
 * les longues plages identiques étant masquées comme dans `git diff`.
 */
export function computeTextDiff(before: string, after: string, context = 3): TextDiff {
  const lines = diffLines(before, after)
  let added = 0
  let removed = 0
  const keep = new Array<boolean>(lines.length).fill(false)
  lines.forEach((line, index) => {
    if (line.kind === 'context') return
    if (line.kind === 'added') added++
    else removed++
    const start = Math.max(0, index - context)
    const end = Math.min(lines.length - 1, index + context)
    for (let k = start; k <= end; k++) keep[k] = true
  })

  const hunks: DiffHunk[] = []
  let current: DiffLine[] | null = null
  lines.forEach((line, index) => {
    if (keep[index]) {
      if (!current) {
        current = []
        hunks.push({ lines: current })
      }
      current.push(line)
    } else {
      current = null
    }
  })
  return { hunks, added, removed }
}
