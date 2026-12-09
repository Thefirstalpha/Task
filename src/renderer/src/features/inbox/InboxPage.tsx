import {
  Archive,
  Check,
  ClipboardPaste,
  FileUp,
  FolderKanban,
  Inbox as InboxIcon,
  Plus,
  Split,
  Trash2,
} from 'lucide-react'
import { useMemo, useState, type DragEvent, type FormEvent } from 'react'
import { Link, useSearch } from 'wouter'
import { formatIsoDateFr, isValidIsoTime } from '@shared/dates'
import type { IngestionStageOutcome, SourceKind, SourceStatus } from '@shared/ingestion/model'
import {
  EVENT_TYPES,
  TASK_PRIORITIES,
  type EventType,
  type ProjectSummary,
  type SourceItemSummary,
  type TaskPriority,
  type TransverseTopicSummary,
} from '@shared/workspace/model'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { useT } from '../../i18n'
import { useAiConfig } from '../../lib/ai'
import { getApi } from '../../lib/api'
import { cx } from '../../lib/cx'
import { queryClient, useWorkspaceMutation, useWorkspaceQuery } from '../../lib/workspace'
import { AiAnalysisPanel } from './AiReviewCard'
import { SourceAttachmentsView } from './SourceAttachmentsView'
import { SourceExtractView } from './SourceExtractView'
import { SourceImpactCard, type ImpactRunState } from './SourceImpactCard'

type QueueFilter = SourceStatus | 'all'

interface FragmentDraftTask {
  key: string
  title: string
  priority: TaskPriority
  dueDate: string
  dueTime: string
}

interface FragmentDraft {
  key: string
  projectId: string
  createEvent: boolean
  eventType: EventType
  occurredAt: string
  eventTitle: string
  eventContent: string
  createNote: boolean
  noteTitle: string
  noteBody: string
  topicIds: string[]
  tasks: FragmentDraftTask[]
}

function defaultEventTypeForKind(kind: SourceKind): EventType {
  switch (kind) {
    case 'email':
      return 'email'
    case 'teams':
      return 'teams'
    case 'meeting':
      return 'meeting'
    default:
      return 'update'
  }
}

function makeInitialFragment(source: SourceItemSummary, key: string): FragmentDraft {
  return {
    key,
    projectId: '',
    createEvent: true,
    eventType: defaultEventTypeForKind(source.kind),
    occurredAt: source.occurredAt,
    eventTitle: source.title,
    eventContent: source.rawText || `Source : ${source.title}`,
    createNote: false,
    noteTitle: source.title,
    noteBody: source.rawText,
    topicIds: [],
    tasks: [],
  }
}

function describeStageError(outcome: Extract<IngestionStageOutcome, { ok: false }>): string {
  switch (outcome.reason) {
    case 'cancelled':
      return ''
    case 'invalid-file':
      return 'Format de fichier non pris en charge (.msg, .eml, PDF, docx, pptx, xlsx, csv, txt, md ou image).'
    case 'too-large':
      return 'Fichier trop volumineux (limite 32 Mo).'
    case 'empty':
      return 'Le fichier ou le presse-papiers est vide.'
    case 'vault-unavailable':
      return 'Base chiffrée indisponible.'
    case 'parse-failed':
      return 'Impossible d’extraire ce contenu.'
  }
}

export default function InboxPage() {
  const t = useT()
  const searchString = useSearch()
  const params = useMemo(() => new URLSearchParams(searchString), [searchString])
  const requestedId = params.get('id')
  const duplicateQueryFlag = params.get('duplicate') === '1'

  const [queueFilter, setQueueFilter] = useState<QueueFilter>('pending')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [manualTextOpen, setManualTextOpen] = useState(false)
  const [manualText, setManualText] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [banner, setBanner] = useState<{
    tone: 'info' | 'warn'
    text: string
    links?: { label: string; href: string }[]
  } | null>(null)

  const sourcesQuery = useWorkspaceQuery('sourcesList', {})
  const projectsQuery = useWorkspaceQuery('projectsList', { includeArchived: false })
  const topicsQuery = useWorkspaceQuery('topicsList', { includeArchived: false })
  const updateStatus = useWorkspaceMutation('sourceUpdateStatus')
  const deleteSource = useWorkspaceMutation('sourceDelete')

  const allSources = useMemo(() => sourcesQuery.data ?? [], [sourcesQuery.data])
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data])
  const topics = useMemo(() => topicsQuery.data ?? [], [topicsQuery.data])

  const filteredSources = useMemo(() => {
    if (queueFilter === 'all') return allSources
    return allSources.filter((s) => s.status === queueFilter)
  }, [allSources, queueFilter])

  const activeSourceId =
    requestedId && allSources.some((s) => s.id === requestedId)
      ? requestedId
      : selectedId && allSources.some((s) => s.id === selectedId)
        ? selectedId
        : (filteredSources[0]?.id ?? null)

  const selectedSource = useMemo(
    () => (activeSourceId ? (allSources.find((s) => s.id === activeSourceId) ?? null) : null),
    [allSources, activeSourceId],
  )

  const aiConfig = useAiConfig()
  const aiReady = aiConfig?.ready === true
  const [impactRuns, setImpactRuns] = useState<Record<string, ImpactRunState>>({})

  /** Post-actions (ADR-028) : la proposition est enregistrée, et survit donc à une navigation. */
  const requestImpact = async (sourceId: string) => {
    const update = (state: ImpactRunState) =>
      setImpactRuns((prev) => ({ ...prev, [sourceId]: state }))
    update({ running: true, error: null, notice: null })
    try {
      const outcome = await getApi().ai.planSourceImpact({ sourceId })
      if (!outcome.ok) {
        const base = t.ai.errors[outcome.reason]
        update({
          running: false,
          error: outcome.detail ? `${base} (${outcome.detail})` : base,
          notice: null,
        })
      } else {
        update({
          running: false,
          error: null,
          notice: outcome.saved
            ? null
            : 'Source classée hors projet : aucune documentation ni suivi de projet à mettre à jour.',
        })
      }
      await queryClient.invalidateQueries({ queryKey: ['workspace'] })
    } catch {
      update({ running: false, error: t.ai.errors['provider-error'], notice: null })
    }
  }

  const handleCommitted =
    (sourceId: string) =>
    (text: string, links: { label: string; href: string }[], postActions: boolean) => {
      setBanner({ tone: 'info', text, links })
      // La source reste affichée pour suivre ses répercussions.
      setSelectedId(sourceId)
      if (postActions) void requestImpact(sourceId)
    }

  const applyOutcomes = async (outcomes: readonly IngestionStageOutcome[]) => {
    const firstSuccess = outcomes.find((item) => item.ok)
    if (firstSuccess) {
      await queryClient.invalidateQueries({ queryKey: ['workspace'] })
      setQueueFilter('pending')
      setSelectedId(firstSuccess.sourceId)
      if (firstSuccess.duplicateOfId) {
        setBanner({
          tone: 'warn',
          text: 'Doublon détecté : une source identique existe déjà dans Task.',
        })
      } else {
        setBanner({
          tone: 'info',
          text: 'Source ingérée et copiée localement. Choisis son classement ci-dessous.',
        })
      }
      return
    }
    const firstFailure = outcomes.find((item) => !item.ok && item.reason !== 'cancelled')
    if (firstFailure && !firstFailure.ok) {
      const msg = describeStageError(firstFailure)
      if (msg) setBanner({ tone: 'warn', text: msg })
    }
  }

  const handlePickFiles = async () => {
    const outcomes = await getApi().ingestion.pickFiles()
    await applyOutcomes(outcomes)
  }

  const handlePasteClipboard = async () => {
    const outcome = await getApi().ingestion.pasteFromSystemClipboard()
    await applyOutcomes([outcome])
  }

  const handleManualTextSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!manualText.trim()) return
    const outcome = await getApi().ingestion.stageClipboardPayload({ text: manualText })
    setManualText('')
    setManualTextOpen(false)
    await applyOutcomes([outcome])
  }

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setIsDragging(false)
    const files = [...event.dataTransfer.files]
    if (files.length > 0) {
      const outcomes: IngestionStageOutcome[] = []
      for (const file of files) {
        outcomes.push(await getApi().ingestion.stageDroppedFile(file))
      }
      await applyOutcomes(outcomes)
      return
    }
    const text = event.dataTransfer.getData('text/plain')
    const html = event.dataTransfer.getData('text/html')
    if (text || html) {
      const outcome = await getApi().ingestion.stageClipboardPayload({ text, html })
      await applyOutcomes([outcome])
    }
  }

  return (
    <>
      <PageHeader
        title={t.inbox.title}
        subtitle={t.inbox.subtitle}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setManualTextOpen((open) => !open)}>
              <Plus size={15} aria-hidden />
              {t.inbox.manualPaste}
            </Button>
            <Button variant="secondary" onClick={() => void handlePasteClipboard()}>
              <ClipboardPaste size={15} aria-hidden />
              {t.inbox.pasteClipboard}
            </Button>
            <Button variant="primary" onClick={() => void handlePickFiles()}>
              <FileUp size={15} aria-hidden />
              {t.inbox.pickFiles}
            </Button>
          </div>
        }
      />

      <div
        onDragOver={(e) => {
          e.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => void handleDrop(e)}
        className={cx(
          'mb-5 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-5 text-center transition-colors',
          isDragging
            ? 'border-pink bg-surface-2 text-fg'
            : 'border-border-strong bg-surface text-fg-2',
        )}
      >
        <InboxIcon size={20} aria-hidden className="mb-1.5 text-pink" />
        <p className="text-sm font-medium text-fg">
          Glisse-dépose un e-mail Outlook (<code>.msg</code>, <code>.eml</code>), un PDF, un
          document Word (<code>.docx</code>), une présentation PowerPoint (<code>.pptx</code>), une
          image ou un extrait Teams
        </p>
        <p className="mt-1 text-xs text-muted">
          Une copie locale dédupliquée est archivée dans le coffre applicatif avant classement.
        </p>
      </div>

      {manualTextOpen ? (
        <Card className="mb-5" accent title="Ingestion directe de texte ou fil Teams">
          <form onSubmit={(e) => void handleManualTextSubmit(e)} className="grid gap-3">
            <textarea
              rows={5}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Colle ici un message Teams, un e-mail copié ou des notes en vrac…"
              className="rounded-md border border-border-strong bg-surface-2 p-3 text-sm text-fg"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setManualTextOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="primary" disabled={!manualText.trim()}>
                Ingérer l’extrait
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {banner || duplicateQueryFlag ? (
        <div
          role="status"
          className={cx(
            'mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs',
            banner?.tone === 'warn' || duplicateQueryFlag
              ? 'border-amber-500/40 bg-surface-2 text-amber-300'
              : 'border-teal/40 bg-surface-2 text-teal',
          )}
        >
          <div className="flex flex-wrap items-center gap-3">
            <span>
              {banner?.text ??
                'Doublon détecté : une source identique existe déjà dans la boîte d’ingestion.'}
            </span>
            {banner?.links?.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                <FolderKanban size={12} aria-hidden />
                {link.label}
              </Link>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-muted hover:text-fg"
          >
            Fermer
          </button>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Filtrer les sources"
          value={queueFilter}
          onChange={setQueueFilter}
          options={[
            {
              value: 'pending',
              label: `${t.inbox.statuses.pending} (${allSources.filter((s) => s.status === 'pending').length})`,
            },
            { value: 'processed', label: t.inbox.statuses.processed },
            { value: 'archived', label: t.inbox.statuses.archived },
            { value: 'all', label: 'Toutes' },
          ]}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <Card accent title={`Sources (${filteredSources.length})`}>
          {filteredSources.length === 0 ? (
            <p className="text-sm text-muted">{t.inbox.emptyQueue}</p>
          ) : (
            <ul className="divide-y divide-border">
              {filteredSources.map((source) => {
                const active = selectedSource?.id === source.id
                return (
                  <li key={source.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(source.id)}
                      className={cx(
                        'w-full py-3 px-2 text-left transition-colors hover:bg-surface-2',
                        active && 'rounded-md bg-surface-2',
                      )}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-muted">
                        <Badge tone={source.status === 'pending' ? 'accent' : 'neutral'}>
                          {t.inbox.kinds[source.kind]}
                        </Badge>
                        <span className="tk-tabular">{formatIsoDateFr(source.occurredAt)}</span>
                      </div>
                      <p className="line-clamp-2 text-sm font-medium text-fg">{source.title}</p>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                        <span className="truncate">{source.senderOrAuthor || 'Saisie locale'}</span>
                        {source.attachments.length > 0 ? (
                          <span>
                            {source.attachments.length} pièce
                            {source.attachments.length > 1 ? 's' : ''}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        {selectedSource ? (
          <div className="grid gap-5">
            <Card
              accent
              title={selectedSource.title}
              subtitle={`${t.inbox.kinds[selectedSource.kind]} · ${formatIsoDateFr(selectedSource.occurredAt)}${selectedSource.senderOrAuthor ? ` · ${selectedSource.senderOrAuthor}` : ''}`}
              actions={
                <div className="flex flex-wrap gap-1.5">
                  {selectedSource.status !== 'archived' ? (
                    <Button
                      variant="ghost"
                      onClick={() =>
                        void updateStatus.mutateAsync({ id: selectedSource.id, status: 'archived' })
                      }
                    >
                      <Archive size={14} aria-hidden />
                      Archiver
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      onClick={() =>
                        void updateStatus.mutateAsync({ id: selectedSource.id, status: 'pending' })
                      }
                    >
                      Remettre à classer
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    iconOnly
                    aria-label="Supprimer la source"
                    onClick={() => void deleteSource.mutateAsync({ id: selectedSource.id })}
                  >
                    <Trash2 size={14} aria-hidden />
                  </Button>
                </div>
              }
            >
              {selectedSource.participants.length > 0 ? (
                <p className="mb-3 text-xs text-muted">
                  Participants : {selectedSource.participants.join(', ')}
                </p>
              ) : null}

              {selectedSource.rawText ? (
                <pre className="mb-4 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-surface-2 p-3 text-xs leading-relaxed text-fg-2">
                  {selectedSource.rawText}
                </pre>
              ) : null}

              <SourceAttachmentsView attachments={selectedSource.attachments} />
              <SourceExtractView
                key={`extract-${selectedSource.id}`}
                sourceId={selectedSource.id}
              />
            </Card>

            <AiAnalysisPanel
              key={`ai-${selectedSource.id}`}
              source={selectedSource}
              projects={projects}
              topics={topics}
              onCommitted={handleCommitted(selectedSource.id)}
            />

            <SourceImpactCard
              key={`impact-${selectedSource.id}`}
              source={selectedSource}
              projects={projects}
              aiReady={aiReady}
              run={impactRuns[selectedSource.id]}
              onRequest={() => void requestImpact(selectedSource.id)}
            />

            <ManualSplitCard
              key={selectedSource.id}
              source={selectedSource}
              projects={projects}
              topics={topics}
              aiReady={aiReady}
              onCommitted={handleCommitted(selectedSource.id)}
            />
          </div>
        ) : (
          <Card accent>
            <p className="text-sm text-muted">
              Sélectionne une source dans la file à gauche ou importe un nouveau document pour le
              classer.
            </p>
          </Card>
        )}
      </div>
    </>
  )
}

function ManualSplitCard({
  source,
  projects,
  topics,
  aiReady,
  onCommitted,
}: {
  source: SourceItemSummary
  projects: readonly ProjectSummary[]
  topics: readonly TransverseTopicSummary[]
  /** IA prête : la validation principale déclenche aussi les post-actions (ADR-028). */
  aiReady: boolean
  onCommitted: (
    message: string,
    links: { label: string; href: string }[],
    postActions: boolean,
  ) => void
}) {
  const t = useT()
  const commitManual = useWorkspaceMutation('sourceCommitManual')
  const [counter, setCounter] = useState(1)
  const [fragments, setFragments] = useState<FragmentDraft[]>(() => [
    makeInitialFragment(source, 'frag-0'),
  ])
  const [createdSummary, setCreatedSummary] = useState<{
    projectIds: string[]
    events: number
    notes: number
    tasks: number
  } | null>(null)

  const updateFragment = (key: string, updater: (prev: FragmentDraft) => FragmentDraft) => {
    setFragments((prev) => prev.map((frag) => (frag.key === key ? updater(frag) : frag)))
  }

  const addFragment = () => {
    const nextKey = `frag-${counter}`
    setCounter((c) => c + 1)
    setFragments((prev) => [...prev, makeInitialFragment(source, nextKey)])
  }

  const removeFragment = (key: string) => {
    setFragments((prev) => (prev.length > 1 ? prev.filter((f) => f.key !== key) : prev))
  }

  const addTaskToFragment = (key: string) => {
    const taskKey = `task-${counter}`
    setCounter((c) => c + 1)
    updateFragment(key, (frag) => ({
      ...frag,
      tasks: [
        ...frag.tasks,
        { key: taskKey, title: '', priority: 'medium', dueDate: '', dueTime: '' },
      ],
    }))
  }

  const canSubmit = fragments.every((frag) => {
    const hasProject = frag.projectId !== ''
    const hasEvent = hasProject && frag.createEvent && frag.eventTitle.trim() !== ''
    const hasNote = frag.createNote && frag.noteTitle.trim() !== ''
    const hasTask = frag.tasks.some((tk) => tk.title.trim() !== '')
    return hasEvent || hasNote || hasTask
  })

  const handleSubmit = async (postActions: boolean) => {
    if (!canSubmit) return

    const result = await commitManual.mutateAsync({
      sourceId: source.id,
      markProcessed: true,
      items: fragments.map((frag) => {
        const projectId = frag.projectId || null
        const validTasks = frag.tasks
          .filter((tk) => tk.title.trim() !== '')
          .map((tk) => ({
            title: tk.title.trim(),
            priority: tk.priority,
            dueDate: tk.dueDate.trim() || null,
            dueTime: tk.dueDate.trim() && isValidIsoTime(tk.dueTime) ? tk.dueTime : null,
            topicIds: frag.topicIds,
          }))

        return {
          projectId,
          event:
            projectId && frag.createEvent && frag.eventTitle.trim()
              ? {
                  eventType: frag.eventType,
                  occurredAt: frag.occurredAt,
                  title: frag.eventTitle.trim(),
                  content: frag.eventContent.trim(),
                  actors: source.participants,
                  topicIds: frag.topicIds,
                }
              : undefined,
          note:
            frag.createNote && frag.noteTitle.trim()
              ? {
                  title: frag.noteTitle.trim(),
                  bodyMarkdown: frag.noteBody,
                  meetingDate: frag.occurredAt,
                  participants: source.participants,
                  topicIds: frag.topicIds,
                }
              : undefined,
          tasks: validTasks.length > 0 ? validTasks : undefined,
        }
      }),
    })

    const touchedProjects = [
      ...new Set(fragments.map((f) => f.projectId).filter((id) => id !== '')),
    ]
    const links: { label: string; href: string }[] = touchedProjects.map((pid) => ({
      label: 'Ouvrir le projet',
      href: `/projects/${pid}`,
    }))
    if (result.taskIds.length > 0) {
      links.push({ label: 'Voir dans la planification', href: '/planning' })
    }
    setCreatedSummary({
      projectIds: touchedProjects,
      events: result.eventIds.length,
      notes: result.noteIds.length,
      tasks: result.taskIds.length,
    })
    onCommitted(
      `Enregistré : ${result.eventIds.length} événement(s), ${result.noteIds.length} note(s), ${result.taskIds.length} tâche(s).`,
      links,
      postActions,
    )
  }

  return (
    <Card
      title="Classement & découpage manuel"
      subtitle="Rattache la source à un projet, crée une action transverse sans projet, ou découpe en plusieurs sujets."
      actions={
        <Button variant="secondary" onClick={addFragment}>
          <Split size={14} aria-hidden />
          Découper (+1 sujet)
        </Button>
      }
    >
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void handleSubmit(aiReady)
        }}
        className="grid gap-4"
      >
        {fragments.map((frag, index) => {
          const isProjectSelected = frag.projectId !== ''
          return (
            <div key={frag.key} className="rounded-lg border border-border bg-surface-2 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-fg">
                  Sujet {index + 1}
                  {fragments.length > 1 ? ` sur ${fragments.length}` : ''}
                </h4>
                {fragments.length > 1 ? (
                  <Button
                    variant="ghost"
                    onClick={() => removeFragment(frag.key)}
                    aria-label={`Retirer le sujet ${index + 1}`}
                  >
                    <Trash2 size={13} aria-hidden />
                    Retirer
                  </Button>
                ) : null}
              </div>

              <div className="mb-3 grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-medium text-fg-2">
                  Destination (projet ou transverse)
                  <select
                    aria-label={`Projet du sujet ${index + 1}`}
                    value={frag.projectId}
                    onChange={(e) =>
                      updateFragment(frag.key, (prev) => ({ ...prev, projectId: e.target.value }))
                    }
                    className="h-9 rounded-md border border-border-strong bg-surface px-2.5 text-sm text-fg"
                  >
                    <option value="">Transverse sans projet (notes / tâches autonomes)</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1 text-xs font-medium text-fg-2">
                  Date métier
                  <input
                    type="date"
                    value={frag.occurredAt}
                    onChange={(e) =>
                      updateFragment(frag.key, (prev) => ({
                        ...prev,
                        occurredAt: e.target.value,
                      }))
                    }
                    className="h-9 rounded-md border border-border-strong bg-surface px-2.5 text-sm text-fg"
                  />
                </label>
              </div>

              {topics.length > 0 ? (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {topics.map((topic) => {
                    const active = frag.topicIds.includes(topic.id)
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() =>
                          updateFragment(frag.key, (prev) => ({
                            ...prev,
                            topicIds: active
                              ? prev.topicIds.filter((id) => id !== topic.id)
                              : [...prev.topicIds, topic.id],
                          }))
                        }
                        className={cx(
                          'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs',
                          active ? 'border-pink bg-surface text-fg' : 'border-border text-muted',
                        )}
                      >
                        <span
                          aria-hidden
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: topic.color }}
                        />
                        {topic.name}
                      </button>
                    )
                  })}
                </div>
              ) : null}

              {isProjectSelected ? (
                <div className="mb-3 rounded border border-border bg-surface p-3">
                  <label className="mb-2 flex items-center gap-2 text-xs font-medium text-fg">
                    <input
                      type="checkbox"
                      checked={frag.createEvent}
                      onChange={(e) =>
                        updateFragment(frag.key, (prev) => ({
                          ...prev,
                          createEvent: e.target.checked,
                        }))
                      }
                      className="accent-pink"
                    />
                    Consigner dans l’historique du projet
                  </label>

                  {frag.createEvent ? (
                    <div className="grid gap-2">
                      <div className="grid gap-2 sm:grid-cols-[170px_1fr]">
                        <select
                          aria-label={`Type d’événement sujet ${index + 1}`}
                          value={frag.eventType}
                          onChange={(e) =>
                            updateFragment(frag.key, (prev) => ({
                              ...prev,
                              eventType: e.target.value as EventType,
                            }))
                          }
                          className="h-8 rounded border border-border-strong bg-surface-2 px-2 text-xs text-fg"
                        >
                          {EVENT_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {t.projects.timeline.eventTypes[type]}
                            </option>
                          ))}
                        </select>
                        <input
                          value={frag.eventTitle}
                          onChange={(e) =>
                            updateFragment(frag.key, (prev) => ({
                              ...prev,
                              eventTitle: e.target.value,
                            }))
                          }
                          placeholder="Titre du fait historique…"
                          className="h-8 rounded border border-border-strong bg-surface-2 px-2.5 text-xs text-fg"
                        />
                      </div>
                      <textarea
                        rows={3}
                        value={frag.eventContent}
                        onChange={(e) =>
                          updateFragment(frag.key, (prev) => ({
                            ...prev,
                            eventContent: e.target.value,
                          }))
                        }
                        placeholder="Résumé ou extrait à retenir…"
                        className="rounded border border-border-strong bg-surface-2 px-2.5 py-1.5 text-xs text-fg"
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="mb-3 rounded border border-border bg-surface p-3">
                <label className="flex items-center gap-2 text-xs font-medium text-fg">
                  <input
                    type="checkbox"
                    checked={frag.createNote}
                    onChange={(e) =>
                      updateFragment(frag.key, (prev) => ({
                        ...prev,
                        createNote: e.target.checked,
                      }))
                    }
                    className="accent-teal"
                  />
                  Créer aussi une note {isProjectSelected ? 'sur ce projet' : 'transverse autonome'}
                </label>
                {frag.createNote ? (
                  <div className="mt-2 grid gap-2">
                    <input
                      value={frag.noteTitle}
                      onChange={(e) =>
                        updateFragment(frag.key, (prev) => ({ ...prev, noteTitle: e.target.value }))
                      }
                      placeholder="Titre de la note…"
                      className="h-8 rounded border border-border-strong bg-surface-2 px-2.5 text-xs text-fg"
                    />
                    <textarea
                      rows={3}
                      value={frag.noteBody}
                      onChange={(e) =>
                        updateFragment(frag.key, (prev) => ({ ...prev, noteBody: e.target.value }))
                      }
                      className="rounded border border-border-strong bg-surface-2 px-2.5 py-1.5 text-xs text-fg"
                    />
                  </div>
                ) : null}
              </div>

              <div className="rounded border border-border bg-surface p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-fg">
                    Tâches à extraire ({frag.tasks.length})
                  </span>
                  <Button variant="ghost" onClick={() => addTaskToFragment(frag.key)}>
                    <Plus size={13} aria-hidden />
                    Ajouter une tâche
                  </Button>
                </div>
                {frag.tasks.length > 0 ? (
                  <div className="grid gap-2">
                    {frag.tasks.map((tk, taskIdx) => (
                      <div key={tk.key} className="grid gap-2 sm:grid-cols-[1fr_110px_135px_auto]">
                        <input
                          value={tk.title}
                          onChange={(e) =>
                            updateFragment(frag.key, (prev) => ({
                              ...prev,
                              tasks: prev.tasks.map((item) =>
                                item.key === tk.key ? { ...item, title: e.target.value } : item,
                              ),
                            }))
                          }
                          placeholder={`Action ${taskIdx + 1}…`}
                          className="h-8 rounded border border-border-strong bg-surface-2 px-2.5 text-xs text-fg"
                        />
                        <select
                          aria-label={`Priorité tâche ${taskIdx + 1}`}
                          value={tk.priority}
                          onChange={(e) =>
                            updateFragment(frag.key, (prev) => ({
                              ...prev,
                              tasks: prev.tasks.map((item) =>
                                item.key === tk.key
                                  ? { ...item, priority: e.target.value as TaskPriority }
                                  : item,
                              ),
                            }))
                          }
                          className="h-8 rounded border border-border-strong bg-surface-2 px-2 text-xs text-fg"
                        >
                          {TASK_PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {t.tasks.priorities[p]}
                            </option>
                          ))}
                        </select>
                        <input
                          type="date"
                          aria-label={`Échéance tâche ${taskIdx + 1}`}
                          value={tk.dueDate}
                          onChange={(e) =>
                            updateFragment(frag.key, (prev) => ({
                              ...prev,
                              tasks: prev.tasks.map((item) =>
                                item.key === tk.key ? { ...item, dueDate: e.target.value } : item,
                              ),
                            }))
                          }
                          className="h-8 rounded border border-border-strong bg-surface-2 px-2 text-xs text-fg"
                        />
                        <input
                          type="time"
                          aria-label={`Heure limite tâche ${taskIdx + 1}`}
                          value={tk.dueTime}
                          disabled={!tk.dueDate}
                          onChange={(e) =>
                            updateFragment(frag.key, (prev) => ({
                              ...prev,
                              tasks: prev.tasks.map((item) =>
                                item.key === tk.key ? { ...item, dueTime: e.target.value } : item,
                              ),
                            }))
                          }
                          className="h-8 rounded border border-border-strong bg-surface-2 px-2 text-xs text-fg disabled:opacity-50"
                        />
                        <Button
                          variant="ghost"
                          iconOnly
                          aria-label="Retirer cette tâche"
                          onClick={() =>
                            updateFragment(frag.key, (prev) => ({
                              ...prev,
                              tasks: prev.tasks.filter((item) => item.key !== tk.key),
                            }))
                          }
                        >
                          <Trash2 size={13} aria-hidden />
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          )
        })}

        {createdSummary ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-teal/40 bg-surface-2 px-3 py-2 text-xs text-teal">
            <span>
              Enregistré : {createdSummary.events} événement(s), {createdSummary.notes} note(s),{' '}
              {createdSummary.tasks} tâche(s).
            </span>
            {createdSummary.projectIds.map((pid) => (
              <Link
                key={pid}
                href={`/projects/${pid}`}
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                <FolderKanban size={12} aria-hidden />
                Ouvrir le projet
              </Link>
            ))}
            {createdSummary.tasks > 0 ? (
              <Link href="/planning" className="font-semibold underline">
                Voir dans la planification
              </Link>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2">
          {aiReady ? (
            <Button
              variant="ghost"
              className="text-muted"
              disabled={!canSubmit || commitManual.isPending}
              title="Enregistre le classement sans proposer de mise à jour de la documentation ni des tâches."
              onClick={() => void handleSubmit(false)}
            >
              Valider sans post-action
            </Button>
          ) : null}
          <Button
            type="submit"
            variant="primary"
            disabled={!canSubmit || commitManual.isPending}
            title={
              aiReady
                ? 'Enregistre le classement puis propose les répercussions sur la documentation et les tâches.'
                : undefined
            }
          >
            <Check size={15} aria-hidden />
            Valider le classement ({fragments.length} sujet{fragments.length > 1 ? 's' : ''})
          </Button>
        </div>
      </form>
    </Card>
  )
}
