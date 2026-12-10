import { useMemo } from 'react'
import type { AiChatOperation } from '@shared/ai/model'
import { computeTextDiff } from '@shared/text-diff'
import { TextDiffView } from './TextDiffView'
import { useWorkspaceQuery } from '../lib/workspace'

type UpdateDocPageOperation = Extract<AiChatOperation, { kind: 'update_doc_page' }>

interface DocPageVersion {
  title: string
  bodyMarkdown: string
}

function MissingPageNotice() {
  return (
    <p role="alert" className="text-[11px] text-danger">
      Page introuvable : impossible d’afficher les modifications.
    </p>
  )
}

/** Aperçu « git diff » d'une mise à jour de page de doc proposée par l'IA, avant validation. */
export function DocUpdatePreview({ op }: { op: UpdateDocPageOperation }) {
  const pageQuery = useWorkspaceQuery('projectDocGet', { id: op.pageId })

  if (pageQuery.isPending) {
    return <p className="text-[11px] text-muted">Chargement de la version actuelle…</p>
  }
  if (!pageQuery.data) return <MissingPageNotice />
  return <DocPageDiff current={pageQuery.data} next={op} />
}

/**
 * Diff d'une page de doc entre sa version actuelle et la version proposée (`current` absent :
 * page supprimée entre-temps).
 */
export function DocPageDiff({
  current,
  next,
}: {
  current: DocPageVersion | undefined
  next: DocPageVersion
}) {
  const stats = useMemo(
    () => (current ? computeTextDiff(current.bodyMarkdown, next.bodyMarkdown, 0) : null),
    [current, next.bodyMarkdown],
  )
  if (!current) return <MissingPageNotice />

  const titleChanged = current.title !== next.title
  return (
    <details open className="group grid gap-1.5">
      <summary className="flex cursor-pointer items-center gap-2 text-[11px] text-muted select-none">
        <span className="group-open:hidden">Voir les modifications</span>
        <span className="hidden group-open:inline">Masquer les modifications</span>
        {stats ? (
          <span className="font-mono tabular-nums">
            +{stats.added} −{stats.removed}
            {titleChanged ? ' · titre modifié' : ''}
          </span>
        ) : null}
      </summary>
      <div className="mt-1.5 grid gap-1.5">
        {titleChanged ? (
          <p className="text-[11px] text-fg-2">
            Titre : <del className="text-muted">{current.title}</del> →{' '}
            <ins className="font-semibold text-fg no-underline">{next.title}</ins>
          </p>
        ) : null}
        <TextDiffView
          before={current.bodyMarkdown}
          after={next.bodyMarkdown}
          className="max-h-60"
        />
      </div>
    </details>
  )
}
