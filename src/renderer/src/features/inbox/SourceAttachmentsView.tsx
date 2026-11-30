import { Download, ExternalLink, File as FileIcon, Image as ImageIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { SourceAttachmentSummary } from '@shared/workspace/model'
import { Button } from '../../components/ui/Button'
import { getApi } from '../../lib/api'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
}

function ImagePreview({ storageRef, alt }: { storageRef: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void getApi()
      .ingestion.readImageDataUrl(storageRef)
      .then((url) => {
        if (!cancelled) setSrc(url)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [storageRef])

  if (!src) return null
  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-border bg-surface p-2">
      <img src={src} alt={alt} className="max-h-64 max-w-full rounded object-contain" />
    </div>
  )
}

export function SourceAttachmentsView({
  attachments,
}: {
  attachments: readonly SourceAttachmentSummary[]
}) {
  const [feedback, setFeedback] = useState<string | null>(null)

  if (attachments.length === 0) return null

  const openFile = async (att: SourceAttachmentSummary) => {
    setFeedback(null)
    const ok = await getApi().ingestion.openAttachment(att.storageRef)
    if (!ok) {
      setFeedback(`Impossible d’ouvrir directement ${att.filename} (utilisez Exporter).`)
    }
  }

  const exportFile = async (att: SourceAttachmentSummary) => {
    setFeedback(null)
    const outcome = await getApi().ingestion.exportAttachment({
      storageRef: att.storageRef,
      filename: att.filename,
    })
    if (outcome.ok) {
      setFeedback(`Copie exportée : ${outcome.filePath}`)
    }
  }

  return (
    <div className="grid gap-2.5">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">
        Copies locales & pièces jointes ({attachments.length})
      </h4>
      <ul className="grid gap-2">
        {attachments.map((att) => (
          <li key={att.id} className="rounded-lg border border-border bg-surface-2 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 text-xs">
                {att.isImage ? (
                  <ImageIcon size={15} aria-hidden className="shrink-0 text-pink" />
                ) : (
                  <FileIcon size={15} aria-hidden className="shrink-0 text-teal" />
                )}
                <span className="truncate font-medium text-fg">{att.filename}</span>
                <span className="shrink-0 text-muted tk-tabular">
                  ({formatBytes(att.sizeBytes)})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button variant="ghost" onClick={() => void openFile(att)}>
                  <ExternalLink size={13} aria-hidden />
                  Ouvrir
                </Button>
                <Button variant="secondary" onClick={() => void exportFile(att)}>
                  <Download size={13} aria-hidden />
                  Exporter
                </Button>
              </div>
            </div>

            {att.isImage ? <ImagePreview storageRef={att.storageRef} alt={att.filename} /> : null}

            {att.extractedText ? (
              <details className="mt-2">
                <summary className="cursor-pointer text-[11px] font-medium text-teal hover:underline">
                  Texte extrait de {att.filename}
                </summary>
                <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap rounded border border-border bg-surface p-2 text-xs text-fg-2">
                  {att.extractedText}
                </pre>
              </details>
            ) : null}
          </li>
        ))}
      </ul>
      {feedback ? <p className="text-xs text-fg-2">{feedback}</p> : null}
    </div>
  )
}
