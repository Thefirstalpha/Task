import { Loader2, Sparkles, UserRound } from 'lucide-react'
import { useMemo, useState } from 'react'
import { computeTextDiff } from '@shared/text-diff'
import type { ProjectDocPageSummary, ProjectDocRevision } from '@shared/workspace/model'
import { MarkdownView } from '../../components/MarkdownView'
import { TextDiffView } from '../../components/TextDiffView'
import { Badge } from '../../components/ui/Badge'
import { Dialog } from '../../components/ui/Dialog'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { cx } from '../../lib/cx'
import { useWorkspaceQuery } from '../../lib/workspace'

const DATE_TIME = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })

function formatRecordedAt(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : DATE_TIME.format(date)
}

type ViewMode = 'changes' | 'content'

/** Historique consultable des versions d'une page de documentation (lecture seule). */
export function DocHistoryDialog({
  page,
  open,
  onClose,
}: {
  page: ProjectDocPageSummary
  open: boolean
  onClose: () => void
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="wide"
      title={`Historique : ${page.title}`}
      subtitle="Chaque enregistrement du titre ou du contenu, par toi ou par l’IA, crée une version."
    >
      {open ? <DocHistoryBody pageId={page.id} /> : null}
    </Dialog>
  )
}

function DocHistoryBody({ pageId }: { pageId: string }) {
  const revisionsQuery = useWorkspaceQuery('projectDocRevisionsList', { pageId })
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [mode, setMode] = useState<ViewMode>('changes')
  const revisions = useMemo(() => revisionsQuery.data ?? [], [revisionsQuery.data])
  // Lignes ajoutées / supprimées par chaque version par rapport à la précédente.
  const stats = useMemo(
    () =>
      revisions.map((revision, index) =>
        computeTextDiff(revisions[index + 1]?.bodyMarkdown ?? '', revision.bodyMarkdown, 0),
      ),
    [revisions],
  )

  if (revisionsQuery.isPending) {
    return (
      <p role="status" className="flex items-center gap-2 text-xs text-muted">
        <Loader2 size={13} className="animate-spin text-pink" aria-hidden />
        Chargement de l’historique…
      </p>
    )
  }
  if (revisions.length === 0) {
    return <p className="text-xs text-muted">Aucune version enregistrée pour cette page.</p>
  }

  const selectedIndex = Math.max(
    0,
    revisions.findIndex((revision) => revision.id === selectedId),
  )
  const selected = revisions[selectedIndex] as ProjectDocRevision
  const previous = revisions[selectedIndex + 1]

  return (
    <div className="grid gap-4 md:grid-cols-[230px_minmax(0,1fr)]">
      <ul
        aria-label="Versions de la page"
        className="grid max-h-[60vh] content-start gap-1 overflow-y-auto pr-1"
      >
        {revisions.map((revision, index) => {
          const isSelected = index === selectedIndex
          return (
            <li key={revision.id}>
              <button
                type="button"
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => setSelectedId(revision.id)}
                className={cx(
                  'grid w-full gap-0.5 rounded-md border px-2.5 py-2 text-left text-xs transition-colors',
                  isSelected
                    ? 'border-pink/60 bg-pink/10 text-fg'
                    : 'border-transparent text-fg-2 hover:border-border hover:bg-surface-2',
                )}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  {revision.origin === 'ai' ? (
                    <Sparkles
                      size={12}
                      className="shrink-0 text-violet"
                      aria-label="Modifiée par l’IA"
                    />
                  ) : (
                    <UserRound
                      size={12}
                      className="shrink-0 text-teal"
                      aria-label="Modifiée par toi"
                    />
                  )}
                  {formatRecordedAt(revision.recordedAt)}
                </span>
                <span className="truncate text-[11px] text-muted">{revision.title}</span>
                <span className="flex items-center gap-1.5 font-mono text-[10px] text-muted tabular-nums">
                  +{stats[index]?.added ?? 0} −{stats[index]?.removed ?? 0}
                  {index === 0 ? <Badge tone="accent">Actuelle</Badge> : null}
                  {index === revisions.length - 1 ? (
                    <span className="font-sans">· création</span>
                  ) : null}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <section aria-label="Détail de la version" className="grid min-w-0 content-start gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 text-xs text-fg-2">
            <p className="font-semibold text-fg">
              Version du {formatRecordedAt(selected.recordedAt)} ·{' '}
              {selected.origin === 'ai' ? 'modification IA validée' : 'modification manuelle'}
            </p>
            {previous && previous.title !== selected.title ? (
              <p className="mt-0.5">
                Titre : <del className="text-muted">{previous.title}</del> →{' '}
                <ins className="font-semibold text-fg no-underline">{selected.title}</ins>
              </p>
            ) : null}
          </div>
          <SegmentedControl
            ariaLabel="Affichage de la version"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'changes', label: 'Modifications' },
              { value: 'content', label: 'Contenu complet' },
            ]}
          />
        </div>

        {mode === 'changes' ? (
          <TextDiffView
            before={previous?.bodyMarkdown ?? ''}
            after={selected.bodyMarkdown}
            className="max-h-[52vh]"
          />
        ) : (
          <div className="max-h-[52vh] overflow-y-auto rounded-md border border-border bg-surface p-3">
            {selected.bodyMarkdown.trim() ? (
              <MarkdownView content={selected.bodyMarkdown} />
            ) : (
              <p className="text-xs text-muted italic">Page vide.</p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
