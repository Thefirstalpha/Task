import { RotateCcw } from 'lucide-react'
import { Link } from 'wouter'
import { formatIsoDateFr } from '@shared/dates'
import { Badge } from '../../components/ui/Badge'
import { Dialog } from '../../components/ui/Dialog'
import { useT } from '../../i18n'
import { useWorkspaceQuery } from '../../lib/workspace'
import { SourceAttachmentsView } from './SourceAttachmentsView'
import { SourceExtractView } from './SourceExtractView'

export function SourceDetailDialog({
  sourceId,
  onClose,
}: {
  sourceId: string | null
  onClose: () => void
}) {
  return (
    <Dialog
      open={sourceId !== null}
      onClose={onClose}
      title="Source brute archivée"
      subtitle="Trace originale conservée localement pour audit et vérification."
    >
      {sourceId ? <SourceDetailBody key={sourceId} sourceId={sourceId} /> : null}
    </Dialog>
  )
}

function SourceDetailBody({ sourceId }: { sourceId: string }) {
  const t = useT()
  const sourceQuery = useWorkspaceQuery('sourceGet', { id: sourceId })
  const source = sourceQuery.data

  if (sourceQuery.isLoading) {
    return <p className="text-sm text-muted">Chargement de la source…</p>
  }
  if (!source) {
    return <p className="text-sm text-muted">Source introuvable.</p>
  }

  return (
    <div className="grid max-h-[70vh] gap-4 overflow-y-auto pr-1">
      <div>
        <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
          <Badge tone="accent">{t.inbox.kinds[source.kind]}</Badge>
          <span className="tk-tabular">{formatIsoDateFr(source.occurredAt)}</span>
          {source.senderOrAuthor ? <span>· De : {source.senderOrAuthor}</span> : null}
        </div>
        <h3 className="text-base font-semibold text-fg">{source.title}</h3>
        {source.participants.length > 0 ? (
          <p className="mt-1 text-xs text-muted">Participants : {source.participants.join(', ')}</p>
        ) : null}
        <Link
          href={`/inbox?id=${source.id}`}
          className="tk-btn tk-btn--secondary mt-2 inline-flex"
          title="Ouvre la source dans la boîte d’ingestion pour relancer l’analyse IA ou la classer à nouveau."
        >
          <RotateCcw size={14} aria-hidden />
          Relancer l’analyse
        </Link>
      </div>

      {source.rawText ? (
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-surface-2 p-3 text-xs leading-relaxed text-fg-2">
          {source.rawText}
        </pre>
      ) : null}

      <SourceAttachmentsView attachments={source.attachments} />
      <SourceExtractView sourceId={source.id} />
    </div>
  )
}
