import { CheckCircle2, Circle, FileText, FolderKanban, Plus, Tag, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'wouter'
import { markdownToPlainText } from '@shared/markdown-blocks'
import type { TaskPriority } from '@shared/workspace/model'
import { PALETTE } from '@shared/workspace/palette'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ColorPicker } from '../../components/ui/ColorPicker'
import { PageHeader } from '../../components/ui/PageHeader'
import { TopicPicker } from '../../components/ui/TopicPicker'
import { useT } from '../../i18n'
import { cx } from '../../lib/cx'
import { useWorkspaceMutation, useWorkspaceQuery, workspaceErrorCode } from '../../lib/workspace'

export default function TransversePage() {
  const t = useT()
  const [taskTitle, setTaskTitle] = useState('')
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium')
  const [taskTopics, setTaskTopics] = useState<string[]>([])

  const [axisName, setAxisName] = useState('')
  const [axisColor, setAxisColor] = useState<string>(PALETTE[2])
  const [axisError, setAxisError] = useState<string | null>(null)
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null)

  const topicsQuery = useWorkspaceQuery('topicsList', { includeArchived: false })
  const standaloneTasksQuery = useWorkspaceQuery('tasksList', {
    projectId: null,
    includeDone: true,
  })
  const standaloneNotesQuery = useWorkspaceQuery('notesList', {
    projectId: null,
    includeArchived: false,
  })
  const crossViewQuery = useWorkspaceQuery(
    'topicCrossView',
    { topicId: selectedTopicId ?? '' },
    { enabled: Boolean(selectedTopicId) },
  )

  const createTask = useWorkspaceMutation('taskCreate')
  const updateTask = useWorkspaceMutation('taskUpdate')
  const deleteTask = useWorkspaceMutation('taskDelete')
  const createTopic = useWorkspaceMutation('topicCreate')
  const deleteTopic = useWorkspaceMutation('topicDelete')

  const topics = topicsQuery.data ?? []
  const standaloneTasks = standaloneTasksQuery.data ?? []
  const standaloneNotes = standaloneNotesQuery.data ?? []
  const topicMap = new Map(topics.map((topic) => [topic.id, topic]))

  const addStandaloneTask = async () => {
    const trimmed = taskTitle.trim()
    if (!trimmed) return
    await createTask.mutateAsync({
      projectId: null,
      title: trimmed,
      priority: taskPriority,
      topicIds: taskTopics,
    })
    setTaskTitle('')
    setTaskTopics([])
  }

  const addAxis = async () => {
    const trimmed = axisName.trim()
    if (!trimmed) return
    setAxisError(null)
    try {
      const res = await createTopic.mutateAsync({ name: trimmed, color: axisColor })
      setAxisName('')
      setSelectedTopicId(res.id)
    } catch (failure) {
      setAxisError(t.errors[workspaceErrorCode(failure)])
    }
  }

  return (
    <>
      <PageHeader title={t.transverse.title} subtitle={t.transverse.subtitle} />

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Tâches autonomes hors projet */}
        <Card accent title={t.transverse.standaloneTasks}>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void addStandaloneTask()
            }}
            className="mb-4 flex flex-col gap-2.5"
          >
            <div className="flex gap-2">
              <input
                value={taskTitle}
                onChange={(event) => setTaskTitle(event.target.value)}
                placeholder={t.transverse.standalonePlaceholder}
                className="h-9 min-w-0 flex-1 rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
              />
              <select
                aria-label="Priorité"
                value={taskPriority}
                onChange={(event) => setTaskPriority(event.target.value as TaskPriority)}
                className="h-9 rounded-md border border-border-strong bg-surface-2 px-2 text-xs text-fg"
              >
                {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                  <option key={p} value={p}>
                    {t.tasks.priorities[p]}
                  </option>
                ))}
              </select>
              <Button type="submit" variant="primary" disabled={!taskTitle.trim()}>
                <Plus size={15} aria-hidden />
                Ajouter
              </Button>
            </div>
            {topics.length > 0 ? (
              <TopicPicker topics={topics} selectedIds={taskTopics} onChange={setTaskTopics} />
            ) : null}
          </form>

          {standaloneTasks.length === 0 ? (
            <p className="text-sm text-muted">{t.transverse.standaloneEmpty}</p>
          ) : (
            <ul className="divide-y divide-border">
              {standaloneTasks.map((task) => {
                const done = task.columnStatus === 'done'
                return (
                  <li key={task.id} className="flex items-center gap-2.5 py-2.5">
                    <button
                      type="button"
                      aria-label={done ? 'Rouvrir la tâche' : 'Terminer la tâche'}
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
                    <div className="min-w-0 flex-1">
                      <p className={cx('text-sm text-fg', done && 'line-through text-muted')}>
                        {task.title}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                        <span>{t.tasks.priorities[task.priority]}</span>
                        {task.topicIds.map((topicId) => {
                          const topic = topicMap.get(topicId)
                          if (!topic) return null
                          return (
                            <span
                              key={topicId}
                              className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px]"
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
                    </div>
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

        {/* Notes autonomes hors projet */}
        <Card
          title={t.transverse.standaloneNotes}
          actions={
            <Link href="/notes" className="tk-btn tk-btn--secondary">
              <FileText size={14} aria-hidden />
              Ouvrir l’éditeur
            </Link>
          }
        >
          {standaloneNotes.length === 0 ? (
            <p className="text-sm text-muted">{t.transverse.standaloneNotesEmpty}</p>
          ) : (
            <ul className="divide-y divide-border">
              {standaloneNotes.map((note) => (
                <li key={note.id} className="py-2.5">
                  <Link href="/notes" className="block hover:text-pink">
                    <p className="text-sm font-medium text-fg">{note.title}</p>
                    <p className="mt-0.5 line-clamp-1 text-xs text-muted">
                      {markdownToPlainText(note.bodyMarkdown) || 'Note vide'}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Axes transverses multi-projets */}
      <div className="mt-5 grid gap-5 lg:grid-cols-[360px_1fr]">
        <Card title={t.transverse.axesTitle}>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void addAxis()
            }}
            className="mb-4 flex flex-col gap-2.5"
          >
            <div className="flex gap-2">
              <input
                value={axisName}
                onChange={(event) => setAxisName(event.target.value)}
                placeholder={t.transverse.axisNamePlaceholder}
                className="h-9 min-w-0 flex-1 rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
              />
              <Button type="submit" variant="primary" disabled={!axisName.trim()}>
                <Plus size={15} aria-hidden />
                {t.transverse.newAxis}
              </Button>
            </div>
            <ColorPicker value={axisColor} onChange={setAxisColor} label="Couleur de l'axe" />
            {axisError ? (
              <p role="alert" className="text-xs text-[color:var(--tk-status-critical)]">
                {axisError}
              </p>
            ) : null}
          </form>

          {topics.length === 0 ? (
            <p className="text-sm text-muted">{t.transverse.axesEmpty}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {topics.map((topic) => {
                const selected = selectedTopicId === topic.id
                const count =
                  topic.projectCount + topic.taskCount + topic.noteCount + topic.eventCount
                return (
                  <li key={topic.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedTopicId(topic.id)}
                      className={cx(
                        'flex flex-1 items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors',
                        selected
                          ? 'tk-frame font-medium text-fg'
                          : 'text-fg-2 hover:bg-surface-2 hover:text-fg',
                      )}
                    >
                      <span
                        aria-hidden
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: topic.color }}
                      />
                      <span className="flex-1 truncate">{topic.name}</span>
                      <span className="text-xs text-muted tk-tabular">{count}</span>
                    </button>
                    <Button
                      variant="ghost"
                      iconOnly
                      aria-label={`Supprimer l'axe ${topic.name}`}
                      onClick={() => {
                        if (selectedTopicId === topic.id) setSelectedTopicId(null)
                        void deleteTopic.mutateAsync({ id: topic.id })
                      }}
                    >
                      <Trash2 size={14} aria-hidden />
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <Card
          accent={Boolean(selectedTopicId)}
          title={
            crossViewQuery.data
              ? `Vue transversale : ${crossViewQuery.data.topic.name}`
              : 'Vue croisée d’un axe transverse'
          }
        >
          {!selectedTopicId ? (
            <p className="flex items-center gap-2 text-sm text-fg-2">
              <Tag size={15} aria-hidden className="text-teal" />
              Sélectionne un axe à gauche pour voir tous les projets, notes, faits et tâches liés.
            </p>
          ) : crossViewQuery.data ? (
            <CrossViewContent data={crossViewQuery.data} emptyText={t.transverse.crossViewEmpty} />
          ) : (
            <p className="text-sm text-muted">Chargement…</p>
          )}
        </Card>
      </div>
    </>
  )
}

function CrossViewContent({
  data,
  emptyText,
}: {
  data: NonNullable<ReturnType<typeof useWorkspaceQuery<'topicCrossView'>>['data']>
  emptyText: string
}) {
  const empty =
    data.projects.length === 0 &&
    data.events.length === 0 &&
    data.notes.length === 0 &&
    data.tasks.length === 0

  if (empty) return <p className="text-sm text-muted">{emptyText}</p>

  return (
    <div className="flex flex-col gap-4">
      {data.projects.length > 0 ? (
        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wide uppercase text-muted">
            Projets liés ({data.projects.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {data.projects.map((project) => (
              <Link
                key={project.id}
                href={`/projects/${project.id}`}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-sm text-fg hover:border-border-strong"
              >
                <FolderKanban size={14} aria-hidden style={{ color: project.color }} />
                {project.name}
                {project.code ? <Badge>{project.code}</Badge> : null}
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      {data.tasks.length > 0 ? (
        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wide uppercase text-muted">
            Tâches ({data.tasks.length})
          </h3>
          <ul className="divide-y divide-border rounded-lg border border-border px-3">
            {data.tasks.map((task) => (
              <li key={task.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className={task.columnStatus === 'done' ? 'line-through text-muted' : ''}>
                  {task.title}
                </span>
                <span className="text-xs text-muted">{task.projectName ?? 'Transverse'}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {data.events.length > 0 ? (
        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wide uppercase text-muted">
            Faits d’historique ({data.events.length})
          </h3>
          <ul className="divide-y divide-border rounded-lg border border-border px-3">
            {data.events.map((event) => (
              <li key={event.id} className="py-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-fg">{event.title}</span>
                  <span className="text-xs text-muted tk-tabular">
                    {event.projectName} · {event.occurredAt}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {data.notes.length > 0 ? (
        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wide uppercase text-muted">
            Notes ({data.notes.length})
          </h3>
          <ul className="divide-y divide-border rounded-lg border border-border px-3">
            {data.notes.map((note) => (
              <li key={note.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span>{note.title}</span>
                <span className="text-xs text-muted">{note.projectName ?? 'Transverse'}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
