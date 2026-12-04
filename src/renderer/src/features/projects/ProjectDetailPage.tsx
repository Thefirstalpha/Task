import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Edit3,
  FileText,
  Flag,
  Mail,
  MessageSquare,
  Mic,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { lazy, Suspense, useMemo, useState } from 'react'
import { Link, useLocation, useParams, useSearch } from 'wouter'
import { formatIsoDateFr, todayIsoDate } from '@shared/dates'
import { markdownToPlainText } from '@shared/markdown-blocks'
import type {
  EventType,
  ProjectEventSummary,
  ProjectTimelineEntry,
  TaskPriority,
  TransverseTopicSummary,
} from '@shared/workspace/model'
import { MarkdownView } from '../../components/MarkdownView'
import { PropertiesPanel } from '../../components/PropertiesPanel'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { useT } from '../../i18n'
import { cx } from '../../lib/cx'
import { useWorkspaceMutation, useWorkspaceQuery } from '../../lib/workspace'
import { SourceDetailDialog } from '../inbox/SourceDetailDialog'
import { TaskDialog } from '../planning/TaskDialog'
import { ProjectEventDialog } from './ProjectEventDialog'
import { ProjectFormDialog } from './ProjectFormDialog'

const ProjectDocsView = lazy(() =>
  import('./ProjectDocsView').then((m) => ({ default: m.ProjectDocsView })),
)

type DetailTab = 'timeline' | 'docs' | 'notes' | 'tasks'
type TimelineKindFilter = 'all' | 'event' | 'note' | 'completed_task'

const EVENT_ICON: Record<EventType, typeof Mail> = {
  email: Mail,
  teams: MessageSquare,
  meeting: Mic,
  decision: Sparkles,
  milestone: Flag,
  update: RefreshCw,
}

export default function ProjectDetailPage() {
  const { id = '' } = useParams<{ id: string }>()
  const [, navigate] = useLocation()
  const searchString = useSearch()
  const t = useT()

  const searchParams = useMemo(() => new URLSearchParams(searchString), [searchString])
  const urlTab = searchParams.get('tab') === 'docs' ? 'docs' : null
  const docIdParam = searchParams.get('docId')
  const routeTabKey = `${id}:${urlTab ?? ''}:${docIdParam ?? ''}`

  const [tabState, setTabState] = useState<{ key: string; value: DetailTab }>(() => ({
    key: routeTabKey,
    value: urlTab ?? 'timeline',
  }))
  const tab: DetailTab = tabState.key === routeTabKey ? tabState.value : (urlTab ?? 'timeline')
  const setTab = (next: DetailTab) => setTabState({ key: routeTabKey, value: next })
  const [kindFilter, setKindFilter] = useState<TimelineKindFilter>('all')
  const [topicFilter, setTopicFilter] = useState<string>('')
  const [search, setSearch] = useState('')
  const [editProjectOpen, setEditProjectOpen] = useState(false)
  const [eventDialogOpen, setEventDialogOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState<ProjectEventSummary | null>(null)
  const [viewingSourceId, setViewingSourceId] = useState<string | null>(null)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('medium')

  const projectQuery = useWorkspaceQuery('projectGet', { id }, { enabled: Boolean(id) })
  const projectsQuery = useWorkspaceQuery('projectsList', { includeArchived: false })
  const topicsQuery = useWorkspaceQuery('topicsList', { includeArchived: true })
  const timelineQuery = useWorkspaceQuery(
    'projectTimeline',
    {
      projectId: id,
      filterKind: kindFilter,
      topicId: topicFilter || undefined,
      query: search.trim() || undefined,
    },
    { enabled: Boolean(id) },
  )
  const notesQuery = useWorkspaceQuery(
    'notesList',
    { projectId: id, includeArchived: false },
    { enabled: Boolean(id) },
  )
  const tasksQuery = useWorkspaceQuery(
    'tasksList',
    { projectId: id, includeDone: true },
    { enabled: Boolean(id) },
  )
  const docsQuery = useWorkspaceQuery(
    'projectDocsList',
    { projectId: id },
    { enabled: Boolean(id) },
  )

  const deleteProject = useWorkspaceMutation('projectDelete')
  const deleteEvent = useWorkspaceMutation('projectEventDelete')
  const createTask = useWorkspaceMutation('taskCreate')
  const updateTask = useWorkspaceMutation('taskUpdate')
  const deleteTask = useWorkspaceMutation('taskDelete')
  const createNote = useWorkspaceMutation('noteCreate')

  const topics = useMemo(() => topicsQuery.data ?? [], [topicsQuery.data])
  const topicMap = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics])

  if (projectQuery.isError) {
    return (
      <Card accent>
        <p className="text-sm text-fg-2">Projet introuvable.</p>
        <Link href="/projects" className="tk-btn tk-btn--secondary mt-3 inline-flex">
          <ArrowLeft size={14} aria-hidden />
          Retour aux projets
        </Link>
      </Card>
    )
  }

  const project = projectQuery.data
  if (!project) return <p className="text-sm text-muted">Chargement…</p>

  const timeline = timelineQuery.data ?? []
  const notes = notesQuery.data ?? []
  const tasks = tasksQuery.data ?? []

  const addTask = async () => {
    const trimmed = newTaskTitle.trim()
    if (!trimmed) return
    await createTask.mutateAsync({
      projectId: project.id,
      title: trimmed,
      priority: newTaskPriority,
    })
    setNewTaskTitle('')
  }

  const addProjectNote = async () => {
    const created = await createNote.mutateAsync({
      projectId: project.id,
      title: `Réunion — ${project.name}`,
      bodyMarkdown: '## Participants\n\n## Points clés\n\n- \n\n## Actions\n\n- [ ] ',
      meetingDate: todayIsoDate(),
    })
    navigate(`/notes?id=${created.id}`)
  }

  return (
    <>
      <div className="mb-3">
        <Link
          href="/projects"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-2 hover:text-pink"
        >
          <ArrowLeft size={14} aria-hidden />
          Tous les projets
        </Link>
      </div>

      <PageHeader
        title={project.name}
        subtitle={project.description || t.projects.statuses[project.status]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {project.code ? <Badge tone="accent">{project.code}</Badge> : null}
            <Button onClick={() => setEditProjectOpen(true)}>
              <Edit3 size={14} aria-hidden />
              Modifier
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setEditingEvent(null)
                setEventDialogOpen(true)
              }}
            >
              <Plus size={15} aria-hidden />
              {t.projects.timeline.addEvent}
            </Button>
          </div>
        }
      />

      <div className="mb-5 rounded-lg border border-border bg-surface p-3">
        <PropertiesPanel entityKind="project" entityId={project.id} />
      </div>

      {project.aliases.length > 0 || project.topicIds.length > 0 ? (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {project.aliases.map((alias) => (
            <span
              key={alias}
              className="rounded border border-border bg-surface px-2 py-0.5 text-[11px] text-muted"
            >
              alias : {alias}
            </span>
          ))}
          {project.topicIds.map((topicId) => {
            const topic = topicMap.get(topicId)
            if (!topic) return null
            return (
              <span
                key={topicId}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-xs text-fg"
              >
                <span
                  aria-hidden
                  className="size-2 rounded-full"
                  style={{ backgroundColor: topic.color }}
                />
                {topic.name}
              </span>
            )
          })}
        </div>
      ) : null}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Vues du projet"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'timeline', label: `${t.projects.tabs.timeline} (${timeline.length})` },
            {
              value: 'docs',
              label: `${t.projects.tabs.docs} (${docsQuery.data?.length ?? 0})`,
            },
            { value: 'notes', label: `${t.projects.tabs.notes} (${notes.length})` },
            { value: 'tasks', label: `${t.projects.tabs.tasks} (${tasks.length})` },
          ]}
        />
        <Button
          variant="ghost"
          onClick={() => {
            void deleteProject.mutateAsync({ id: project.id }).then(() => navigate('/projects'))
          }}
        >
          <Trash2 size={14} aria-hidden />
          Supprimer le projet
        </Button>
      </div>

      {tab === 'timeline' ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <SegmentedControl
              ariaLabel="Filtrer l'historique"
              value={kindFilter}
              onChange={setKindFilter}
              options={[
                { value: 'all', label: t.projects.timeline.filterAll },
                { value: 'event', label: t.projects.timeline.filterEvent },
                { value: 'note', label: t.projects.timeline.filterNote },
                { value: 'completed_task', label: t.projects.timeline.filterTask },
              ]}
            />
            {topics.length > 0 ? (
              <select
                aria-label="Filtrer par axe transverse"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                className="h-8 rounded-md border border-border-strong bg-surface px-2.5 text-xs text-fg"
              >
                <option value="">Tous les axes</option>
                {topics.map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {topic.name}
                  </option>
                ))}
              </select>
            ) : null}
            <div className="relative flex-1 sm:max-w-xs">
              <Search
                size={13}
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher dans l'historique…"
                className="h-8 w-full rounded-md border border-border-strong bg-surface pr-3 pl-8 text-xs text-fg"
              />
            </div>
          </div>

          {timeline.length === 0 ? (
            <Card accent>
              <p className="text-sm text-fg-2">{t.projects.timeline.empty}</p>
            </Card>
          ) : (
            <ol className="relative ml-3 border-l-2 border-border-strong pl-6">
              {timeline.map((entry) => (
                <TimelineItem
                  key={entry.id}
                  entry={entry}
                  topicMap={topicMap}
                  onEditEvent={(ev) => {
                    setEditingEvent(ev)
                    setEventDialogOpen(true)
                  }}
                  onDeleteEvent={(eventId) => void deleteEvent.mutateAsync({ id: eventId })}
                  onViewSource={(sid) => setViewingSourceId(sid)}
                />
              ))}
            </ol>
          )}
        </>
      ) : null}

      {tab === 'docs' ? (
        <Suspense fallback={null}>
          <ProjectDocsView
            projectId={project.id}
            projectUpdatedAt={project.updatedAt}
            initialDocId={docIdParam}
          />
        </Suspense>
      ) : null}

      {tab === 'notes' ? (
        <Card
          accent
          title="Notes & comptes-rendus du projet"
          actions={
            <Button variant="primary" onClick={() => void addProjectNote()}>
              <Plus size={14} aria-hidden />
              {t.notes.newNote}
            </Button>
          }
        >
          {notes.length === 0 ? (
            <p className="text-sm text-muted">Aucune note liée à ce projet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {notes.map((note) => (
                <li key={note.id} className="py-3">
                  <Link
                    href={`/notes?id=${note.id}`}
                    className="flex items-center justify-between gap-2 hover:text-pink"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-fg">{note.title}</p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-muted">
                        {markdownToPlainText(note.bodyMarkdown) || 'Note vide'}
                      </p>
                    </div>
                    {note.meetingDate ? (
                      <span className="shrink-0 text-xs text-muted tk-tabular">
                        {formatIsoDateFr(note.meetingDate)}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {tab === 'tasks' ? (
        <Card accent title="Tâches du projet">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void addTask()
            }}
            className="mb-4 flex gap-2"
          >
            <input
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder={t.tasks.titlePlaceholder}
              className="h-9 min-w-0 flex-1 rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
            />
            <select
              aria-label="Priorité"
              value={newTaskPriority}
              onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
              className="h-9 rounded-md border border-border-strong bg-surface-2 px-2 text-xs text-fg"
            >
              {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                <option key={p} value={p}>
                  {t.tasks.priorities[p]}
                </option>
              ))}
            </select>
            <Button type="submit" variant="primary" disabled={!newTaskTitle.trim()}>
              <Plus size={15} aria-hidden />
              Ajouter
            </Button>
          </form>

          {tasks.length === 0 ? (
            <p className="text-sm text-muted">Aucune tâche sur ce projet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {tasks.map((task) => {
                const done = task.columnStatus === 'done'
                return (
                  <li key={task.id} className="flex items-center gap-2.5 py-2.5">
                    <button
                      type="button"
                      aria-label={done ? 'Rouvrir la tâche' : 'Marquer comme terminée'}
                      onClick={() =>
                        void updateTask.mutateAsync({
                          id: task.id,
                          columnStatus: done ? 'todo' : 'done',
                        })
                      }
                      className="text-muted hover:text-pink"
                    >
                      {done ? (
                        <CheckCircle2
                          size={18}
                          aria-hidden
                          className="text-[color:var(--tk-status-good)]"
                        />
                      ) : (
                        <Circle size={18} aria-hidden />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTaskId(task.id)}
                      className={cx(
                        'min-w-0 flex-1 text-left text-sm text-fg hover:text-pink',
                        done && 'line-through text-muted',
                      )}
                    >
                      {task.title}
                    </button>
                    <span className="text-xs text-muted">{t.tasks.priorities[task.priority]}</span>
                    <Button
                      variant="ghost"
                      iconOnly
                      aria-label="Supprimer la tâche"
                      onClick={() => void deleteTask.mutateAsync({ id: task.id })}
                    >
                      <Trash2 size={14} aria-hidden />
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      ) : null}

      <ProjectFormDialog
        open={editProjectOpen}
        onClose={() => setEditProjectOpen(false)}
        project={project}
        topics={topics}
      />

      <ProjectEventDialog
        open={eventDialogOpen}
        onClose={() => setEventDialogOpen(false)}
        projectId={project.id}
        event={editingEvent}
        topics={topics}
      />

      <SourceDetailDialog sourceId={viewingSourceId} onClose={() => setViewingSourceId(null)} />

      <TaskDialog
        open={editingTaskId !== null}
        onClose={() => setEditingTaskId(null)}
        task={editingTaskId ? (tasks.find((item) => item.id === editingTaskId) ?? null) : null}
        defaultProjectId={project.id}
        projects={projectsQuery.data ?? [project]}
        topics={topics}
      />
    </>
  )
}

function TimelineItem({
  entry,
  topicMap,
  onEditEvent,
  onDeleteEvent,
  onViewSource,
}: {
  entry: ProjectTimelineEntry
  topicMap: Map<string, TransverseTopicSummary>
  onEditEvent: (event: ProjectEventSummary) => void
  onDeleteEvent: (id: string) => void
  onViewSource: (sourceId: string) => void
}) {
  const t = useT()

  if (entry.kind === 'event') {
    const { event } = entry
    const Icon = EVENT_ICON[event.eventType]
    return (
      <li className="relative mb-4">
        <span
          aria-hidden
          className="absolute top-3 -left-[33px] flex size-4 items-center justify-center rounded-full border border-border-strong bg-surface text-pink"
        >
          <Icon size={10} />
        </span>
        <div className="tk-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="font-semibold text-pink tk-tabular">
                  {formatIsoDateFr(event.occurredAt)}
                </span>
                <span>·</span>
                <span>{t.projects.timeline.eventTypes[event.eventType]}</span>
                {event.actors.length > 0 ? <span>· {event.actors.join(', ')}</span> : null}
              </div>
              <h3 className="mt-1 text-sm font-semibold text-fg">{event.title}</h3>
            </div>
            <div className="flex gap-1">
              <Button
                variant="ghost"
                iconOnly
                aria-label="Modifier"
                onClick={() => onEditEvent(event)}
              >
                <Edit3 size={13} aria-hidden />
              </Button>
              <Button
                variant="ghost"
                iconOnly
                aria-label="Supprimer"
                onClick={() => onDeleteEvent(event.id)}
              >
                <Trash2 size={13} aria-hidden />
              </Button>
            </div>
          </div>
          {event.content ? (
            <div className="mt-2 text-fg-2">
              <MarkdownView content={event.content} />
            </div>
          ) : null}
          {event.sourceId || event.sourceRef || event.topicIds.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
              {event.sourceId ? (
                <button
                  type="button"
                  onClick={() => {
                    if (event.sourceId) onViewSource(event.sourceId)
                  }}
                  className="font-medium text-teal hover:underline"
                >
                  Voir la source
                </button>
              ) : null}
              {event.sourceRef ? <span>Source : {event.sourceRef}</span> : null}
              {event.topicIds.map((topicId) => {
                const topic = topicMap.get(topicId)
                if (!topic) return null
                return (
                  <span
                    key={topicId}
                    className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5"
                  >
                    <span
                      className="size-1.5 rounded-full"
                      style={{ backgroundColor: topic.color }}
                    />
                    {topic.name}
                  </span>
                )
              })}
            </div>
          ) : null}
        </div>
      </li>
    )
  }

  if (entry.kind === 'note') {
    const { note } = entry
    return (
      <li className="relative mb-4">
        <span
          aria-hidden
          className="absolute top-3 -left-[33px] flex size-4 items-center justify-center rounded-full border border-border-strong bg-surface text-teal"
        >
          <FileText size={10} />
        </span>
        <div className="tk-card p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-muted">
            <span>
              <strong className="text-teal tk-tabular">{formatIsoDateFr(entry.date)}</strong> · Note
              de réunion
              {note.participants.length > 0 ? ` · ${note.participants.join(', ')}` : ''}
            </span>
            <Link href={`/notes?id=${note.id}`} className="font-medium text-teal hover:underline">
              Ouvrir la note
            </Link>
          </div>
          <h3 className="mt-1 text-sm font-semibold text-fg">{note.title}</h3>
          {note.bodyMarkdown ? (
            <div className="mt-1.5 max-h-24 overflow-hidden">
              <MarkdownView content={note.bodyMarkdown} />
            </div>
          ) : null}
        </div>
      </li>
    )
  }

  const { task } = entry
  return (
    <li className="relative mb-4">
      <span
        aria-hidden
        className="absolute top-3 -left-[33px] flex size-4 items-center justify-center rounded-full border border-border-strong bg-surface text-[color:var(--tk-status-good)]"
      >
        <CheckCircle2 size={10} />
      </span>
      <div className="tk-card p-3.5">
        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span>
            <strong className="text-[color:var(--tk-status-good)] tk-tabular">
              {formatIsoDateFr(entry.date)}
            </strong>{' '}
            · Tâche terminée
          </span>
        </div>
        <p className="mt-1 text-sm font-medium text-fg">{task.title}</p>
      </div>
    </li>
  )
}
