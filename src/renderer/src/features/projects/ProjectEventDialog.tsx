import { Loader2, Sparkles } from 'lucide-react'
import { useId, useState } from 'react'
import { todayIsoDate } from '@shared/dates'
import {
  EVENT_TYPES,
  type EventType,
  type ProjectEventSummary,
  type TransverseTopicSummary,
} from '@shared/workspace/model'
import { RichMarkdownEditor } from '../../components/RichMarkdownEditor'
import { TextDiffView } from '../../components/TextDiffView'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { TopicPicker } from '../../components/ui/TopicPicker'
import { useT } from '../../i18n'
import { useAiConfig } from '../../lib/ai'
import { clearDraft, useDraftField } from '../../lib/form-draft'
import { getApi } from '../../lib/api'
import { useWorkspaceMutation, workspaceErrorCode } from '../../lib/workspace'

interface ProjectEventDialogProps {
  open: boolean
  onClose: () => void
  projectId: string
  event?: ProjectEventSummary | null
  topics: readonly TransverseTopicSummary[]
}

export function ProjectEventDialog({
  open,
  onClose,
  projectId,
  event,
  topics,
}: ProjectEventDialogProps) {
  const t = useT()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={event ? 'Modifier le fait d’historique' : t.projects.timeline.addEvent}
      subtitle="Consigne une décision, un point oral, un échange Teams ou un e-mail daté."
    >
      {open ? (
        <ProjectEventForm
          key={event?.id ?? 'new'}
          onClose={onClose}
          projectId={projectId}
          event={event}
          topics={topics}
        />
      ) : null}
    </Dialog>
  )
}

function ProjectEventForm({
  onClose,
  projectId,
  event,
  topics,
}: Omit<ProjectEventDialogProps, 'open'>) {
  const t = useT()
  const baseId = useId()
  // Brouillon conservé si le dialogue se ferme sans validation.
  const draftKey = `project-event:${projectId}:${event?.id ?? 'new'}`
  const [eventType, setEventType] = useDraftField<EventType>(
    draftKey,
    'eventType',
    event?.eventType ?? 'meeting',
  )
  const [occurredAt, setOccurredAt] = useDraftField(
    draftKey,
    'occurredAt',
    event?.occurredAt ?? todayIsoDate(),
  )
  const [title, setTitle] = useDraftField(draftKey, 'title', event?.title ?? '')
  const [actorsText, setActorsText] = useDraftField(
    draftKey,
    'actors',
    event?.actors.join(', ') ?? '',
  )
  const [sourceRef, setSourceRef] = useDraftField(draftKey, 'sourceRef', event?.sourceRef ?? '')
  const [content, setContent] = useDraftField(draftKey, 'content', event?.content ?? '')
  const [topicIds, setTopicIds] = useDraftField<string[]>(
    draftKey,
    'topicIds',
    event?.topicIds ?? [],
  )
  const [error, setError] = useState<string | null>(null)
  const aiConfig = useAiConfig()
  const [reformatting, setReformatting] = useState(false)
  const [reformatProposal, setReformatProposal] = useState<string | null>(null)
  const [reformatError, setReformatError] = useState<string | null>(null)

  // Reformatage du contenu du fait par l'IA, avec le contexte du projet : proposition à relire.
  const reformatWithAi = async () => {
    setReformatting(true)
    setReformatError(null)
    try {
      const outcome = await getApi().ai.reformatNote({
        projectId,
        title: title.trim() || 'Fait consigné',
        bodyMarkdown: content,
        kind: 'fact',
      })
      if (outcome.ok) setReformatProposal(outcome.markdown)
      else setReformatError(t.ai.errors[outcome.reason])
    } finally {
      setReformatting(false)
    }
  }

  const createEvent = useWorkspaceMutation('projectEventCreate')
  const updateEvent = useWorkspaceMutation('projectEventUpdate')
  const busy = createEvent.isPending || updateEvent.isPending

  const submit = async () => {
    const trimmed = title.trim()
    if (!trimmed) return
    setError(null)
    const actors = actorsText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)

    try {
      if (event) {
        await updateEvent.mutateAsync({
          id: event.id,
          eventType,
          occurredAt,
          title: trimmed,
          content: content.trim(),
          actors,
          sourceRef: sourceRef.trim(),
          topicIds,
        })
      } else {
        await createEvent.mutateAsync({
          projectId,
          eventType,
          occurredAt,
          title: trimmed,
          content: content.trim(),
          actors,
          sourceRef: sourceRef.trim(),
          topicIds,
        })
      }
      clearDraft(draftKey)
      onClose()
    } catch (failure) {
      setError(t.errors[workspaceErrorCode(failure)])
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
      className="flex flex-col gap-3.5"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${baseId}-type`} className="mb-1 block text-xs font-medium text-fg-2">
            {t.projects.timeline.fields.type}
          </label>
          <select
            id={`${baseId}-type`}
            value={eventType}
            onChange={(e) => setEventType(e.target.value as EventType)}
            className="h-9 w-full rounded-md border border-border-strong bg-surface-2 px-2.5 text-sm text-fg"
          >
            {EVENT_TYPES.map((value) => (
              <option key={value} value={value}>
                {t.projects.timeline.eventTypes[value]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${baseId}-date`} className="mb-1 block text-xs font-medium text-fg-2">
            {t.projects.timeline.fields.date}
          </label>
          <input
            id={`${baseId}-date`}
            type="date"
            required
            value={occurredAt}
            onChange={(e) => setOccurredAt(e.target.value)}
            className="h-9 w-full rounded-md border border-border-strong bg-surface-2 px-2.5 text-sm text-fg"
          />
        </div>
      </div>

      <div>
        <label htmlFor={`${baseId}-title`} className="mb-1 block text-xs font-medium text-fg-2">
          {t.projects.timeline.fields.title}
        </label>
        <input
          id={`${baseId}-title`}
          required
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ex. Validation architecture SSO par l’équipe Sécurité"
          className="h-9 w-full rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${baseId}-actors`} className="mb-1 block text-xs font-medium text-fg-2">
            {t.projects.timeline.fields.actors}
          </label>
          <input
            id={`${baseId}-actors`}
            value={actorsText}
            onChange={(e) => setActorsText(e.target.value)}
            placeholder="Paul, Sophie…"
            className="h-9 w-full rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
          />
        </div>
        <div>
          <label htmlFor={`${baseId}-ref`} className="mb-1 block text-xs font-medium text-fg-2">
            {t.projects.timeline.fields.sourceRef}
          </label>
          <input
            id={`${baseId}-ref`}
            value={sourceRef}
            onChange={(e) => setSourceRef(e.target.value)}
            placeholder="Mail « Point Go-Live »"
            className="h-9 w-full rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
          />
        </div>
      </div>

      <div role="group" aria-labelledby={`${baseId}-content`}>
        <p id={`${baseId}-content`} className="mb-1 block text-xs font-medium text-fg-2">
          {t.projects.timeline.fields.content}
        </p>
        {/* Même éditeur Riche ↔ Markdown que les notes : un fait se rédige en Markdown (D04). */}
        <div className="max-h-72 overflow-y-auto rounded-md border border-border-strong bg-surface-2 p-2">
          <RichMarkdownEditor
            value={content}
            onChange={setContent}
            placeholder="Ce qui a été dit ou décidé (titres #, listes -, cases - [ ], tableaux…)"
          />
        </div>
        <div className="mt-1.5 flex flex-wrap items-center justify-end gap-2">
          {reformatError ? (
            <p role="alert" className="mr-auto text-xs text-danger">
              {reformatError}
            </p>
          ) : null}
          <Button
            variant="ghost"
            disabled={reformatting || !aiConfig?.ready || content.trim() === ''}
            title={
              aiConfig?.ready
                ? 'Reformate le contenu avec le contexte du projet (proposition à relire)'
                : 'Configure l’IA dans les paramètres pour reformater un fait'
            }
            onClick={() => void reformatWithAi()}
          >
            {reformatting ? (
              <Loader2 size={13} className="animate-spin" aria-hidden />
            ) : (
              <Sparkles size={13} aria-hidden />
            )}
            {reformatting ? 'Reformatage…' : 'Reformater avec l’IA'}
          </Button>
        </div>
        {reformatProposal !== null ? (
          <div className="mt-2 grid gap-2 rounded-md border border-border-strong p-2.5">
            <p className="text-xs font-semibold text-fg">Proposition de reformatage</p>
            <TextDiffView
              before={content}
              after={reformatProposal}
              context={2}
              className="max-h-48"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setReformatProposal(null)}>
                Rejeter
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setContent(reformatProposal)
                  setReformatProposal(null)
                }}
              >
                Appliquer au contenu
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {topics.length > 0 ? (
        <div>
          <span className="mb-1.5 block text-xs font-medium text-fg-2">
            {t.projects.fields.topics}
          </span>
          <TopicPicker topics={topics} selectedIds={topicIds} onChange={setTopicIds} />
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs text-[color:var(--tk-status-critical)]">
          {error}
        </p>
      ) : null}

      <div className="flex justify-end gap-2 border-t border-border pt-3">
        <Button
          variant="ghost"
          onClick={() => {
            clearDraft(draftKey)
            onClose()
          }}
        >
          Annuler
        </Button>
        <Button type="submit" variant="primary" disabled={busy || !title.trim()}>
          {event ? 'Enregistrer' : 'Ajouter à l’historique'}
        </Button>
      </div>
    </form>
  )
}
