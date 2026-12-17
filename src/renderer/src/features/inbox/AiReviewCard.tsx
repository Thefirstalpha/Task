import { Bot, Check, Sparkles, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'wouter'
import type { AiProposal, AiProposalSplit } from '@shared/ai/model'
import {
  EVENT_TYPES,
  TASK_PRIORITIES,
  type EventType,
  type ProjectSummary,
  type SourceItemSummary,
  type TaskPriority,
  type TaskSummary,
  type TransverseTopicSummary,
} from '@shared/workspace/model'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n'
import { getApi } from '../../lib/api'
import { useAiConfig } from '../../lib/ai'
import { cx } from '../../lib/cx'
import { useSettingsStore } from '../../stores/settings'
import {
  queryClient,
  useWorkspaceMutation,
  useWorkspaceQuery,
  workspaceErrorCode,
} from '../../lib/workspace'
import { isValidIsoTime } from '@shared/dates'

type CommitLinks = { label: string; href: string }[]

interface AiAnalysisPanelProps {
  source: SourceItemSummary
  projects: readonly ProjectSummary[]
  topics: readonly TransverseTopicSummary[]
  onCommitted: (message: string, links: CommitLinks, postActions: boolean) => void
}

/**
 * Analyse IA d'une source à classer ou déjà classée (réanalyse) : lancement, puis file de revue
 * (validation humaine). Une réanalyse signale ce qui est déjà issu de la source.
 */
export function AiAnalysisPanel({ source, projects, topics, onCommitted }: AiAnalysisPanelProps) {
  const t = useT()
  const imagesEnabled = useSettingsStore((state) => state.settings.aiImageAnalysis)
  const config = useAiConfig()
  const reanalysis = source.status === 'processed'
  const analysisQuery = useWorkspaceQuery('sourceAnalysisGet', { sourceId: source.id })
  const tasksQuery = useWorkspaceQuery('tasksList', { includeDone: false })
  const linkedQuery = useWorkspaceQuery(
    'sourceEventsList',
    { sourceId: source.id },
    { enabled: reanalysis },
  )
  const discard = useWorkspaceMutation('sourceAnalysisDelete')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (source.status === 'archived' || !config) return null

  const proposal = analysisQuery.data ?? null
  const linkedEvents = reanalysis && Array.isArray(linkedQuery.data) ? linkedQuery.data : []

  const analyze = async () => {
    setBusy(true)
    setError(null)
    try {
      // Classement et structuration (fiche d'extraction) partent ensemble, en parallèle.
      const [outcome, extraction] = await Promise.all([
        getApi().ai.analyzeSource({ sourceId: source.id }),
        getApi().ai.extractSource({ sourceId: source.id }),
      ])
      const failure = !outcome.ok ? outcome : !extraction.ok ? extraction : null
      if (failure) {
        const base = t.ai.errors[failure.reason]
        const prefix = outcome.ok ? 'Structuration : ' : ''
        setError(`${prefix}${failure.detail ? `${base} (${failure.detail})` : base}`)
      }
      await queryClient.invalidateQueries({ queryKey: ['workspace'] })
    } catch {
      setError(t.ai.errors['provider-error'])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      accent
      title="Analyse IA"
      subtitle="Découpage en sujets, classement, actions attendues et tâches à clore — rien n’est appliqué sans ta validation."
      actions={
        <Button variant="primary" disabled={busy || !config.ready} onClick={() => void analyze()}>
          <Sparkles size={14} aria-hidden />
          {busy
            ? 'Analyse en cours…'
            : proposal || reanalysis
              ? 'Relancer l’analyse'
              : 'Analyser avec l’IA'}
        </Button>
      }
    >
      <p className="mb-3 text-xs text-muted">{t.ai.transmitted(imagesEnabled)}</p>
      {reanalysis ? (
        <div className="mb-3 rounded-md border border-border bg-surface-2 p-2.5 text-xs text-fg-2">
          <p>
            Source déjà classée. Une réanalyse propose seulement ce qui manque ou a changé : rien
            n’est supprimé, et ce que tu valides s’ajoute à l’existant.
          </p>
          {linkedEvents.length > 0 ? (
            <>
              <p className="mt-1.5 font-semibold text-fg">
                Déjà issu de cette source ({linkedEvents.length}) :
              </p>
              <ul className="mt-0.5 list-disc pl-4">
                {linkedEvents.map((event) => (
                  <li key={event.id}>
                    <Link
                      href={`/projects/${event.projectId}`}
                      className="text-teal hover:underline"
                    >
                      {event.projectName}
                    </Link>{' '}
                    · {event.title}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
      {!config.ready ? (
        <p className="text-xs text-fg-2">
          {config.enabled
            ? 'Configuration IA incomplète. '
            : 'L’analyse IA est désactivée (aucune donnée n’est envoyée). '}
          <Link href="/settings" className="font-semibold text-teal hover:underline">
            Ouvrir les paramètres
          </Link>
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mb-2 text-xs text-danger">
          {error}
        </p>
      ) : null}
      {proposal && tasksQuery.data ? (
        <AiReviewForm
          key={proposal.generatedAt}
          source={source}
          proposal={proposal}
          projects={projects}
          topics={topics}
          openTasks={tasksQuery.data}
          aiReady={config.ready}
          onCommitted={onCommitted}
          onReject={() => void discard.mutateAsync({ sourceId: source.id })}
        />
      ) : null}
    </Card>
  )
}

interface TaskDraft {
  key: string
  included: boolean
  title: string
  description: string
  priority: TaskPriority
  dueDate: string
  dueTime: string
}

interface SplitDraft {
  key: string
  included: boolean
  title: string
  summary: string
  reason: string
  eventType: EventType
  occurredAt: string
  destKind: 'project' | 'new_project' | 'transverse'
  projectId: string
  newName: string
  newDescription: string
  newAliases: string[]
  createEvent: boolean
  createNote: boolean
  topicIds: string[]
  tasks: TaskDraft[]
  close: { id: string; title: string; checked: boolean }[]
}

function toDraft(
  split: AiProposalSplit,
  index: number,
  projects: readonly ProjectSummary[],
  openTasks: readonly TaskSummary[],
): SplitDraft {
  const target = split.target
  const knownProjectId =
    target.kind === 'project' && projects.some((project) => project.id === target.projectId)
      ? target.projectId
      : ''
  const destKind: SplitDraft['destKind'] =
    target.kind === 'project' && !knownProjectId ? 'transverse' : target.kind
  return {
    key: `split-${index}`,
    included: true,
    title: split.title,
    summary: split.summary,
    reason: split.reason,
    eventType: split.eventType,
    occurredAt: split.occurredAt,
    destKind,
    projectId: knownProjectId,
    newName: target.kind === 'new_project' ? target.name : '',
    newDescription: target.kind === 'new_project' ? target.description : '',
    newAliases: target.kind === 'new_project' ? target.aliases : [],
    createEvent: destKind !== 'transverse',
    createNote: destKind === 'transverse',
    topicIds: split.topicIds,
    tasks: split.tasks.map((task, taskIndex) => ({
      key: `task-${index}-${taskIndex}`,
      included: true,
      title: task.title,
      description: task.description,
      priority: task.priority,
      dueDate: task.dueDate ?? '',
      dueTime: task.dueTime ?? '',
    })),
    close: split.closeTaskIds.flatMap((id) => {
      const task = openTasks.find((candidate) => candidate.id === id)
      return task ? [{ id, title: task.title, checked: true }] : []
    }),
  }
}

interface AiReviewFormProps {
  source: SourceItemSummary
  proposal: AiProposal
  projects: readonly ProjectSummary[]
  topics: readonly TransverseTopicSummary[]
  openTasks: readonly TaskSummary[]
  onCommitted: (message: string, links: CommitLinks, postActions: boolean) => void
  onReject: () => void
  /** IA prête : la validation principale déclenche aussi les post-actions (ADR-028). */
  aiReady: boolean
}

function AiReviewForm({
  source,
  proposal,
  projects,
  topics,
  openTasks,
  onCommitted,
  onReject,
  aiReady,
}: AiReviewFormProps) {
  const t = useT()
  const commit = useWorkspaceMutation('sourceCommitManual')
  const [drafts, setDrafts] = useState<SplitDraft[]>(() =>
    proposal.splits.map((split, index) => toDraft(split, index, projects, openTasks)),
  )
  const [error, setError] = useState<string | null>(null)

  const patch = (key: string, change: Partial<SplitDraft>) =>
    setDrafts((prev) => prev.map((draft) => (draft.key === key ? { ...draft, ...change } : draft)))

  const patchTask = (key: string, taskKey: string, change: Partial<TaskDraft>) =>
    setDrafts((prev) =>
      prev.map((draft) =>
        draft.key === key
          ? {
              ...draft,
              tasks: draft.tasks.map((task) =>
                task.key === taskKey ? { ...task, ...change } : task,
              ),
            }
          : draft,
      ),
    )

  const included = drafts.filter((draft) => draft.included)
  const isDraftValid = (draft: SplitDraft): boolean => {
    if (draft.destKind === 'project' && !draft.projectId) return false
    if (draft.destKind === 'new_project' && !draft.newName.trim()) return false
    const hasEvent =
      draft.destKind !== 'transverse' && draft.createEvent && draft.title.trim() !== ''
    const hasNote = draft.createNote && draft.title.trim() !== ''
    const hasTasks = draft.tasks.some((task) => task.included && task.title.trim() !== '')
    const hasClose = draft.close.some((task) => task.checked)
    return hasEvent || hasNote || hasTasks || hasClose || draft.destKind === 'new_project'
  }
  const canSubmit = included.length > 0 && included.every(isDraftValid)

  const submit = async (postActions: boolean) => {
    if (!canSubmit) return
    setError(null)
    const participants = source.participants.slice(0, 50)
    const items = included.map((draft) => {
      const tasks = draft.tasks
        .filter((task) => task.included && task.title.trim() !== '')
        .map((task) => ({
          title: task.title.trim(),
          description: task.description,
          priority: task.priority,
          dueDate: task.dueDate.trim() || null,
          dueTime: task.dueDate.trim() && isValidIsoTime(task.dueTime) ? task.dueTime : null,
          topicIds: draft.topicIds,
        }))
      const closeTaskIds = draft.close.filter((task) => task.checked).map((task) => task.id)
      const hasProject = draft.destKind !== 'transverse'
      return {
        projectId: draft.destKind === 'project' ? draft.projectId : null,
        newProject:
          draft.destKind === 'new_project'
            ? {
                name: draft.newName.trim(),
                description: draft.newDescription,
                aliases: draft.newAliases,
              }
            : undefined,
        event:
          hasProject && draft.createEvent && draft.title.trim()
            ? {
                eventType: draft.eventType,
                occurredAt: draft.occurredAt,
                title: draft.title.trim(),
                content: draft.summary,
                actors: participants,
                topicIds: draft.topicIds,
              }
            : undefined,
        note:
          draft.createNote && draft.title.trim()
            ? {
                title: draft.title.trim(),
                bodyMarkdown: draft.summary,
                meetingDate: draft.occurredAt,
                participants,
                topicIds: draft.topicIds,
              }
            : undefined,
        tasks: tasks.length > 0 ? tasks : undefined,
        closeTaskIds: closeTaskIds.length > 0 ? closeTaskIds : undefined,
      }
    })

    try {
      const result = await commit.mutateAsync({ sourceId: source.id, markProcessed: true, items })
      const projectIds = [
        ...new Set([
          ...result.projectIds,
          ...items.map((item) => item.projectId).filter((id): id is string => id !== null),
        ]),
      ]
      const links: CommitLinks = projectIds.map((id) => ({
        label: 'Ouvrir le projet',
        href: `/projects/${id}`,
      }))
      if (result.taskIds.length > 0 || result.closedTaskIds.length > 0) {
        links.push({ label: 'Voir dans la planification', href: '/planning' })
      }
      onCommitted(
        `Proposition IA validée : ${result.projectIds.length} projet(s) créé(s), ${result.eventIds.length} événement(s), ${result.noteIds.length} note(s), ${result.taskIds.length} tâche(s) créée(s), ${result.closedTaskIds.length} tâche(s) clôturée(s).`,
        links,
        postActions,
      )
    } catch (caught) {
      setError(t.errors[workspaceErrorCode(caught)])
    }
  }

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        void submit(aiReady)
      }}
      className="grid gap-4"
    >
      <p className="flex items-center gap-2 text-xs text-fg-2">
        <Bot size={14} aria-hidden className="text-violet" />
        {proposal.splits.length} sujet{proposal.splits.length > 1 ? 's' : ''} proposé
        {proposal.splits.length > 1 ? 's' : ''} par {proposal.model} — vérifie et corrige avant de
        valider.
      </p>

      {drafts.map((draft, index) => (
        <div
          key={draft.key}
          className={cx(
            'rounded-lg border bg-surface-2 p-4',
            draft.included ? 'border-border-strong' : 'border-border opacity-60',
          )}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-fg">
              <input
                type="checkbox"
                aria-label={`Inclure le sujet ${index + 1}`}
                checked={draft.included}
                onChange={(e) => patch(draft.key, { included: e.target.checked })}
                className="accent-pink"
              />
              Sujet {index + 1}
            </label>
            {draft.reason ? (
              <span className="text-[11px] text-muted">Pourquoi : {draft.reason}</span>
            ) : null}
          </div>

          <div className="mb-3 grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-medium text-fg-2">
              Destination
              <select
                aria-label={`Destination du sujet ${index + 1}`}
                value={draft.destKind === 'project' ? `p:${draft.projectId}` : draft.destKind}
                onChange={(e) => {
                  const value = e.target.value
                  if (value === 'transverse') {
                    patch(draft.key, { destKind: 'transverse', createEvent: false })
                  } else if (value === 'new_project') {
                    patch(draft.key, {
                      destKind: 'new_project',
                      createEvent: true,
                      newName: draft.newName || draft.title,
                    })
                  } else {
                    patch(draft.key, {
                      destKind: 'project',
                      projectId: value.slice(2),
                      createEvent: true,
                    })
                  }
                }}
                className="h-9 rounded-md border border-border-strong bg-surface px-2.5 text-sm text-fg"
              >
                <option value="transverse">Transverse (hors projet)</option>
                <option value="new_project">Nouveau projet…</option>
                {projects.map((project) => (
                  <option key={project.id} value={`p:${project.id}`}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-medium text-fg-2">
              Date métier
              <input
                type="date"
                value={draft.occurredAt}
                onChange={(e) => patch(draft.key, { occurredAt: e.target.value })}
                className="h-9 rounded-md border border-border-strong bg-surface px-2.5 text-sm text-fg"
              />
            </label>
          </div>

          {draft.destKind === 'new_project' ? (
            <div className="mb-3 grid gap-2 rounded border border-border bg-surface p-3">
              <label className="grid gap-1 text-xs font-medium text-fg-2">
                Nom du nouveau projet
                <input
                  aria-label={`Nom du nouveau projet du sujet ${index + 1}`}
                  value={draft.newName}
                  onChange={(e) => patch(draft.key, { newName: e.target.value })}
                  className="h-8 rounded border border-border-strong bg-surface-2 px-2.5 text-xs text-fg"
                />
              </label>
              <label className="grid gap-1 text-xs font-medium text-fg-2">
                Description
                <textarea
                  rows={2}
                  value={draft.newDescription}
                  onChange={(e) => patch(draft.key, { newDescription: e.target.value })}
                  className="rounded border border-border-strong bg-surface-2 px-2.5 py-1.5 text-xs text-fg"
                />
              </label>
            </div>
          ) : null}

          <label className="mb-2 grid gap-1 text-xs font-medium text-fg-2">
            Titre
            <input
              value={draft.title}
              onChange={(e) => patch(draft.key, { title: e.target.value })}
              className="h-9 rounded-md border border-border-strong bg-surface px-3 text-sm text-fg"
            />
          </label>
          <label className="mb-3 grid gap-1 text-xs font-medium text-fg-2">
            Ce qui a été dit ou décidé
            <textarea
              rows={3}
              value={draft.summary}
              onChange={(e) => patch(draft.key, { summary: e.target.value })}
              className="rounded-md border border-border-strong bg-surface px-3 py-2 text-xs text-fg"
            />
          </label>

          <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-fg">
            {draft.destKind !== 'transverse' ? (
              <>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={draft.createEvent}
                    onChange={(e) => patch(draft.key, { createEvent: e.target.checked })}
                    className="accent-pink"
                  />
                  Consigner dans l’historique
                </label>
                <select
                  aria-label={`Type d’événement du sujet ${index + 1}`}
                  value={draft.eventType}
                  onChange={(e) => patch(draft.key, { eventType: e.target.value as EventType })}
                  className="h-7 rounded border border-border-strong bg-surface px-2 text-xs text-fg"
                >
                  {EVENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t.projects.timeline.eventTypes[type]}
                    </option>
                  ))}
                </select>
              </>
            ) : null}
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={draft.createNote}
                onChange={(e) => patch(draft.key, { createNote: e.target.checked })}
                className="accent-teal"
              />
              Créer aussi une note
            </label>
          </div>

          {topics.length > 0 ? (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {topics.map((topic) => {
                const active = draft.topicIds.includes(topic.id)
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() =>
                      patch(draft.key, {
                        topicIds: active
                          ? draft.topicIds.filter((id) => id !== topic.id)
                          : [...draft.topicIds, topic.id],
                      })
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

          {draft.tasks.length > 0 ? (
            <div className="mb-3 grid gap-2 rounded border border-border bg-surface p-3">
              <span className="text-xs font-medium text-fg">Actions attendues de ta part</span>
              {draft.tasks.map((task, taskIndex) => (
                <div
                  key={task.key}
                  className="grid items-center gap-2 sm:grid-cols-[auto_1fr_110px_135px]"
                >
                  <input
                    type="checkbox"
                    aria-label={`Créer la tâche ${taskIndex + 1} du sujet ${index + 1}`}
                    checked={task.included}
                    onChange={(e) => patchTask(draft.key, task.key, { included: e.target.checked })}
                    className="accent-pink"
                  />
                  <input
                    value={task.title}
                    aria-label={`Intitulé de la tâche ${taskIndex + 1} du sujet ${index + 1}`}
                    onChange={(e) => patchTask(draft.key, task.key, { title: e.target.value })}
                    className="h-8 rounded border border-border-strong bg-surface-2 px-2.5 text-xs text-fg"
                  />
                  <select
                    aria-label={`Priorité de la tâche ${taskIndex + 1}`}
                    value={task.priority}
                    onChange={(e) =>
                      patchTask(draft.key, task.key, { priority: e.target.value as TaskPriority })
                    }
                    className="h-8 rounded border border-border-strong bg-surface-2 px-2 text-xs text-fg"
                  >
                    {TASK_PRIORITIES.map((priority) => (
                      <option key={priority} value={priority}>
                        {t.tasks.priorities[priority]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    aria-label={`Échéance de la tâche ${taskIndex + 1}`}
                    value={task.dueDate}
                    onChange={(e) => patchTask(draft.key, task.key, { dueDate: e.target.value })}
                    className="h-8 rounded border border-border-strong bg-surface-2 px-2 text-xs text-fg"
                  />
                  <input
                    type="time"
                    aria-label={`Heure limite de la tâche ${taskIndex + 1}`}
                    value={task.dueTime}
                    disabled={!task.dueDate}
                    onChange={(e) => patchTask(draft.key, task.key, { dueTime: e.target.value })}
                    className="h-8 rounded border border-border-strong bg-surface-2 px-2 text-xs text-fg disabled:opacity-50"
                  />
                </div>
              ))}
            </div>
          ) : null}

          {draft.close.length > 0 ? (
            <div className="grid gap-1.5 rounded border border-border bg-surface p-3">
              <span className="text-xs font-medium text-fg">Tâches à clôturer (réponse reçue)</span>
              {draft.close.map((task) => (
                <label key={task.id} className="flex items-center gap-2 text-xs text-fg">
                  <input
                    type="checkbox"
                    checked={task.checked}
                    onChange={(e) =>
                      patch(draft.key, {
                        close: draft.close.map((item) =>
                          item.id === task.id ? { ...item, checked: e.target.checked } : item,
                        ),
                      })
                    }
                    className="accent-pink"
                  />
                  Clôturer : {task.title}
                </label>
              ))}
            </div>
          ) : null}
        </div>
      ))}

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" onClick={onReject}>
          <Trash2 size={14} aria-hidden />
          Rejeter la proposition
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          {aiReady ? (
            <Button
              variant="ghost"
              className="text-muted"
              disabled={!canSubmit || commit.isPending}
              title="Enregistre le classement sans proposer de mise à jour de la documentation ni des tâches."
              onClick={() => void submit(false)}
            >
              Valider sans post-action
            </Button>
          ) : null}
          <Button
            type="submit"
            variant="primary"
            disabled={!canSubmit || commit.isPending}
            title={
              aiReady
                ? 'Enregistre le classement puis propose les répercussions sur la documentation et les tâches.'
                : undefined
            }
          >
            <Check size={15} aria-hidden />
            Valider la proposition ({included.length} sujet{included.length > 1 ? 's' : ''})
          </Button>
        </div>
      </div>
    </form>
  )
}
