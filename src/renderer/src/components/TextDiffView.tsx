import { useMemo } from 'react'
import { computeTextDiff, type DiffLine } from '@shared/text-diff'

interface TextDiffViewProps {
  before: string
  after: string
  /** Nombre de lignes inchangées affichées autour de chaque modification. */
  context?: number
  className?: string
}

const SIGN: Record<DiffLine['kind'], string> = { added: '+', removed: '−', context: ' ' }
const ROW_CLASS: Record<DiffLine['kind'], string> = {
  added: 'tk-diff-added',
  removed: 'tk-diff-removed',
  context: '',
}
const LABEL: Record<DiffLine['kind'], string | undefined> = {
  added: 'Ajouté',
  removed: 'Supprimé',
  context: undefined,
}

/** Rendu « git diff » ligne à ligne d'un texte brut (aucun HTML interprété). */
export function TextDiffView({ before, after, context = 3, className }: TextDiffViewProps) {
  const diff = useMemo(() => computeTextDiff(before, after, context), [before, after, context])

  if (diff.hunks.length === 0) {
    return <p className="text-[11px] text-muted italic">Aucune modification du contenu.</p>
  }

  return (
    <div
      role="table"
      aria-label={`Différences : ${diff.added} ligne(s) ajoutée(s), ${diff.removed} supprimée(s)`}
      className={`tk-diff overflow-auto rounded-md border border-border bg-surface font-mono text-[11px] leading-[1.45] ${className ?? ''}`}
    >
      {diff.hunks.map((hunk, hunkIndex) => (
        <div key={hunkIndex} role="rowgroup">
          {hunkIndex > 0 ? (
            <div
              role="row"
              aria-label="Lignes inchangées masquées"
              className="border-y border-border bg-surface-2 px-2 text-center text-muted select-none"
            >
              ⋯
            </div>
          ) : null}
          {hunk.lines.map((line, lineIndex) => (
            <div
              key={lineIndex}
              role="row"
              aria-label={LABEL[line.kind]}
              className={`flex min-w-max ${ROW_CLASS[line.kind]}`}
            >
              <span
                aria-hidden
                className="w-8 shrink-0 pr-1 text-right text-muted tabular-nums select-none"
              >
                {line.oldLine ?? ''}
              </span>
              <span
                aria-hidden
                className="w-8 shrink-0 pr-1 text-right text-muted tabular-nums select-none"
              >
                {line.newLine ?? ''}
              </span>
              <span aria-hidden className="w-4 shrink-0 text-center text-fg select-none">
                {SIGN[line.kind]}
              </span>
              <span role="cell" className="pr-2 whitespace-pre text-fg">
                {line.text || ' '}
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
