import { Inbox } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'wouter'
import type { IngestionStageOutcome } from '@shared/ingestion/model'
import { getApi } from '../lib/api'
import { queryClient } from '../lib/workspace'

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

export default function GlobalIngestionLayer() {
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const [, navigate] = useLocation()

  useEffect(() => {
    const finishOutcome = async (outcome: IngestionStageOutcome | undefined) => {
      if (!outcome || !outcome.ok) return
      await queryClient.invalidateQueries({ queryKey: ['workspace'] })
      const suffix = outcome.duplicateOfId ? '&duplicate=1' : ''
      navigate(`/inbox?id=${outcome.sourceId}${suffix}`)
    }

    const hasFiles = (e: DragEvent): boolean =>
      Boolean(e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files'))

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      dragDepth.current += 1
      setDragging(true)
    }

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
    }

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDragging(false)
    }

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      // Sur /inbox, la zone dédiée gère déjà le dépôt si elle a stoppé la propagation.
      e.preventDefault()
      dragDepth.current = 0
      setDragging(false)
      const files = Array.from(e.dataTransfer?.files ?? [])
      if (files.length === 0) return
      void (async () => {
        let firstSuccess: IngestionStageOutcome | undefined
        for (const file of files) {
          const outcome = await getApi().ingestion.stageDroppedFile(file)
          if (outcome.ok && !firstSuccess) firstSuccess = outcome
        }
        await finishOutcome(firstSuccess)
      })()
    }

    const onPaste = (e: ClipboardEvent) => {
      if (isEditableTarget(e.target)) return
      const clip = e.clipboardData
      if (!clip) return

      const [firstFile] = Array.from(clip.files ?? [])
      if (firstFile) {
        e.preventDefault()
        void getApi().ingestion.stageDroppedFile(firstFile).then(finishOutcome)
        return
      }

      const text = clip.getData('text/plain')
      const html = clip.getData('text/html')
      if (!text.trim() && !html.trim()) return
      // Ne pas détourner un collage volontaire sur une note déjà ouverte sauf s'il est hors champ.
      if (window.location.hash.startsWith('#/notes')) return
      e.preventDefault()
      void getApi().ingestion.stageClipboardPayload({ text, html }).then(finishOutcome)
    }

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('paste', onPaste)
    }
  }, [navigate])

  if (!dragging) return null

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-bg/80 backdrop-blur-xs"
    >
      <div className="tk-card tk-card--accent flex flex-col items-center gap-2 border-2 border-dashed border-pink px-8 py-6 text-center">
        <Inbox size={28} aria-hidden className="text-pink" />
        <p className="text-base font-semibold text-fg">Déposer dans la boîte d’ingestion Task</p>
        <p className="text-xs text-muted">
          E-mail Outlook (.msg/.eml), PDF, document Word, image ou texte
        </p>
      </div>
    </div>
  )
}
