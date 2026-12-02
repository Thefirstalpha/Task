import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Circle,
  ExternalLink,
  KanbanSquare,
  ListChecks,
  Plus,
  Search,
} from 'lucide-react'
import { useEffect, useMemo, useState, type DragEvent, type FormEvent } from 'react'
import { Link, useLocation, useSearch } from 'wouter'
import { addDaysIso, compareDue, formatDue, isDuePast, todayIsoDate } from '@shared/dates'
import {
  TASK_COLUMN_STATUSES,
  type ProjectSummary,
  type TaskColumnStatus,
  type TaskPriority,
  type TaskSummary,
  type TransverseTopicSummary,
} from '@shared/workspace/model'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { useT } from '../../i18n'
import { cx } from '../../lib/cx'
import { useWorkspaceMutation, useWorkspaceQuery } from '../../lib/workspace'
import { TaskDialog } from './TaskDialog'

type ViewMode = 'kanban' | 'list'
type SortKey = 'priority' | 'dueDate' | 'importance' | 'project'
type DueFilter = 'all' | 'overdue' | 'week' | 'undated'

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
}

const PRIORITY_TONE: Record<TaskPriority, string> = {
  urgent: 'text-danger border-danger/40',
  high: 'text-pink border-pink/40',
  medium: 'text-fg-2 border-border',
  low: 'text-muted border-border',
}

function compareTasks(
  a: TaskSummary,
  b: TaskSummary,
  sortBy: SortKey,
  projectNames: ReadonlyMap<string, string>,
): number {
  if (sortBy === 'dueDate') {
    const byDue = compareDue(a, b)
    if (byDue !== 0) return byDue
  } else if (sortBy === 'importance') {
    const byImp = b.importance - a.importance
    if (byImp !== 0) return byImp
  } else if (sortBy === 'project') {
    const nameA = a.projectId ? (projectNames.get(a.projectId) ?? '') : '~~~'
    const nameB = b.projectId ? (projectNames.get(b.projectId) ?? '') : '~~~'
    const byProj = nameA.localeCompare(nameB, 'fr')
    if (byProj !== 0) return byProj
  }

  const byPriority = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
  if (byPriority !== 0) return byPriority
  const byImp = b.importance - a.importance
  if (byImp !== 0) return byImp
  return a.position - b.position
}

export default function PlanningPage() {
  const t = useT()
  const tasksQuery = useWorkspaceQuery('tasksList', { includeDone: true })
  const projectsQuery = useWorkspaceQuery('projectsList', { includeArchived: false })
  const topicsQuery = useWorkspaceQuery('topicsList', { includeArchived: false })
  const createTask = useWorkspaceMutation('taskCreate')
  const updateTask = useWorkspaceMutation('taskUpdate')

  const searchString = useSearch()
  const [, navigate] = useLocation()
  const requestedTaskId = useMemo(
    () => new URLSearchParams(searchString).get('taskId'),
    [searchString],
  )

  const [viewMode, setViewMode] = useState<ViewMode>('kanban')
  const [sortBy, setSortBy] = useState<SortKey>('priority')
  const [scopeFilter, setScopeFilter] = useState<string>('all')
  const [topicFilter, setTopicFilter] = useState<string>('')
  const [dueFilter, setDueFilter] = useState<DueFilter>('all')
  const [search, setSearch] = useState('')
  const [showDone, setShowDone] = useState(true)
  // Horloge de l'écran : une échéance passe « en retard » à l'heure dite, sans rechargement.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [defaultColumn, setDefaultColumn] = useState<TaskColumnStatus>('todo')
  const [quickTitles, setQuickTitles] = useState<Record<TaskColumnStatus, string>>({
    todo: '',
    in_progress: '',
    waiting: '',
    done: '',
  })

  const [dragTaskId, setDragTaskId] = useState<string | null>(null)
  const [dragOverColumn, setDragOverColumn] = useState<TaskColumnStatus | null>(null)

  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data])
  const topics = useMemo(() => topicsQuery.data ?? [], [topicsQuery.data])
  const allTasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data])

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])
  const projectNameMap = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects])
  const topicMap = useMemo(() => new Map(topics.map((tp) => [tp.id, tp])), [topics])

  const today = todayIsoDate(new Date(now))
  const weekLimit = addDaysIso(today, 7)

  // Calculé hors mémoïsation : l'horloge change toutes les 30 s et le calcul reste négligeable.
  const pastDueIds = new Set(
    allTasks.filter((task) => isDuePast(task.dueDate, task.dueTime, now)).map((task) => task.id),
  )

  const filteredTasks = (() => {
    const needle = search.trim().toLowerCase()
    const filtered = allTasks.filter((task) => {
      if (!showDone && task.columnStatus === 'done') return false
      if (scopeFilter === 'standalone' && task.projectId !== null) return false
      if (scopeFilter !== 'all' && scopeFilter !== 'standalone' && task.projectId !== scopeFilter) {
        return false
      }
      if (topicFilter && !task.topicIds.includes(topicFilter)) return false
      if (dueFilter === 'overdue' && (!pastDueIds.has(task.id) || task.columnStatus === 'done')) {
        return false
      }
      if (
        dueFilter === 'week' &&
        (!task.dueDate || task.dueDate > weekLimit || task.columnStatus === 'done')
      ) {
        return false
      }
      if (dueFilter === 'undated' && task.dueDate !== null) return false
      if (needle) {
        const proj = task.projectId ? (projectNameMap.get(task.projectId) ?? '') : ''
        const match =
          task.title.toLowerCase().includes(needle) ||
          task.description.toLowerCase().includes(needle) ||
          task.waitingOn.toLowerCase().includes(needle) ||
          proj.toLowerCase().includes(needle)
        if (!match) return false
      }
      return true
    })

    return [...filtered].sort((a, b) => compareTasks(a, b, sortBy, projectNameMap))
  })()

  const columns = useMemo(() => {
    const grouped: Record<TaskColumnStatus, TaskSummary[]> = {
      todo: [],
      in_progress: [],
      waiting: [],
      done: [],
    }
    for (const task of filteredTasks) {
      grouped[task.columnStatus].push(task)
    }
    return grouped
  }, [filteredTasks])

  const editingTask = useMemo(() => {
    const id = editingTaskId ?? requestedTaskId
    return id ? (allTasks.find((item) => item.id === id) ?? null) : null
  }, [allTasks, editingTaskId, requestedTaskId])

  const isDialogOpen = dialogOpen || (requestedTaskId !== null && editingTask !== null)

  const openNewTask = (column: TaskColumnStatus = 'todo') => {
    setEditingTaskId(null)
    setDefaultColumn(column)
    setDialogOpen(true)
  }

  const openEditTask = (task: TaskSummary) => {
    setEditingTaskId(task.id)
    setDefaultColumn(task.columnStatus)
    setDialogOpen(true)
  }

  const closeDialog = () => {
    setDialogOpen(false)
    setEditingTaskId(null)
    if (requestedTaskId) navigate('/planning')
  }

  const submitQuickAdd = async (event: FormEvent, column: TaskColumnStatus) => {
    event.preventDefault()
    const title = quickTitles[column].trim()
    if (!title) return
    const projectId = scopeFilter !== 'all' && scopeFilter !== 'standalone' ? scopeFilter : null
    await createTask.mutateAsync({
      projectId,
      title,
      columnStatus: column,
      topicIds: topicFilter ? [topicFilter] : [],
    })
    setQuickTitles((prev) => ({ ...prev, [column]: '' }))
  }

  const postponeToTomorrow = (taskId: string) => {
    void updateTask.mutateAsync({ id: taskId, dueDate: addDaysIso(today, 1) })
  }

  const moveTaskToColumn = (taskId: string, columnStatus: TaskColumnStatus) => {
    const current = allTasks.find((item) => item.id === taskId)
    if (!current || current.columnStatus === columnStatus) return
    void updateTask.mutateAsync({ id: taskId, columnStatus })
  }

  const onColumnDrop = (event: DragEvent<HTMLElement>, targetColumn: TaskColumnStatus) => {
    event.preventDefault()
    const payloadId = event.dataTransfer.getData('text/task-id') || dragTaskId
    setDragOverColumn(null)
    setDragTaskId(null)
    if (payloadId) moveTaskToColumn(payloadId, targetColumn)
  }

  const visibleColumns: readonly TaskColumnStatus[] = showDone
    ? TASK_COLUMN_STATUSES
    : TASK_COLUMN_STATUSES.filter((col) => col !== 'done')

  return (
    <>
      <PageHeader
        title={t.planning.title}
        subtitle={t.planning.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              ariaLabel="Mode d’affichage de la planification"
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'kanban', label: t.planning.views.kanban, icon: KanbanSquare },
                { value: 'list', label: t.planning.views.list, icon: ListChecks },
              ]}
            />
            <Button variant="primary" onClick={() => openNewTask('todo')}>
              <Plus size={15} aria-hidden />
              {t.planning.newTask}
            </Button>
          </div>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search
            size={14}
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrer les tâches…"
            className="h-9 w-full rounded-md border border-border-strong bg-surface pr-3 pl-8 text-xs text-fg"
          />
        </div>

        <select
          aria-label="Filtrer par projet ou portée"
          value={scopeFilter}
          onChange={(e) => setScopeFilter(e.target.value)}
          className="h-9 rounded-md border border-border-strong bg-surface px-2.5 text-xs text-fg"
        >
          <option value="all">Toutes (projets + transverses)</option>
          <option value="standalone">Transverses autonomes uniquement</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              Projet : {p.name}
            </option>
          ))}
        </select>

        {topics.length > 0 ? (
          <select
            aria-label="Filtrer par axe transverse"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className="h-9 rounded-md border border-border-strong bg-surface px-2.5 text-xs text-fg"
          >
            <option value="">Tous les axes</option>
            {topics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.name}
              </option>
            ))}
          </select>
        ) : null}

        <select
          aria-label="Filtrer par échéance"
          value={dueFilter}
          onChange={(e) => setDueFilter(e.target.value as DueFilter)}
          className="h-9 rounded-md border border-border-strong bg-surface px-2.5 text-xs text-fg"
        >
          <option value="all">Toutes échéances</option>
          <option value="overdue">En retard</option>
          <option value="week">Dans les 7 jours</option>
          <option value="undated">Sans date</option>
        </select>

        <select
          aria-label="Trier les tâches"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="h-9 rounded-md border border-border-strong bg-surface px-2.5 text-xs text-fg"
        >
          <option value="priority">Tri : {t.planning.sortBy.priority}</option>
          <option value="dueDate">Tri : {t.planning.sortBy.dueDate}</option>
          <option value="importance">Tri : {t.planning.sortBy.importance}</option>
          <option value="project">Tri : {t.planning.sortBy.project}</option>
        </select>

        <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-xs text-fg-2">
          <input
            type="checkbox"
            checked={showDone}
            onChange={(e) => setShowDone(e.target.checked)}
            className="accent-pink"
          />
          Afficher terminées
        </label>
      </div>

      {viewMode === 'kanban' ? (
        <div
          className={cx(
            'grid gap-4',
            visibleColumns.length === 4 ? 'md:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-3',
          )}
        >
          {visibleColumns.map((column) => {
            const list = columns[column]
            const isOver = dragOverColumn === column
            return (
              <section
                key={column}
                aria-label={`Colonne ${t.tasks.statuses[column]}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOverColumn(column)
                }}
                onDragLeave={() => {
                  if (dragOverColumn === column) setDragOverColumn(null)
                }}
                onDrop={(e) => onColumnDrop(e, column)}
                className={cx(
                  'flex min-h-[420px] flex-col rounded-xl border bg-surface p-3 transition-colors',
                  isOver ? 'border-pink bg-surface-2' : 'border-border',
                )}
              >
                <div className="mb-3 flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-fg">{t.tasks.statuses[column]}</h2>
                    <Badge tone={column === 'in_progress' ? 'accent' : 'neutral'}>
                      {list.length}
                    </Badge>
                  </div>
                  <Button
                    variant="ghost"
                    iconOnly
                    aria-label={`Ajouter dans ${t.tasks.statuses[column]}`}
                    onClick={() => openNewTask(column)}
                  >
                    <Plus size={14} aria-hidden />
                  </Button>
                </div>

                <form
                  onSubmit={(e) => void submitQuickAdd(e, column)}
                  className="mb-2.5 flex items-center gap-1.5"
                >
                  <input
                    value={quickTitles[column]}
                    onChange={(e) =>
                      setQuickTitles((prev) => ({ ...prev, [column]: e.target.value }))
                    }
                    placeholder="+ Ajouter une tâche…"
                    aria-label={`Ajout rapide dans ${t.tasks.statuses[column]}`}
                    className="h-7 min-w-0 flex-1 rounded-md border border-border bg-surface-2 px-2 text-xs text-fg placeholder:text-muted focus:border-pink focus:outline-none"
                  />
                </form>

                {list.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted">
                    Aucune tâche — glisse une carte ici ou crée une action.
                  </div>
                ) : (
                  <ul className="flex flex-col gap-2.5">
                    {list.map((task) => (
                      <KanbanTaskCard
                        now={now}
                        key={task.id}
                        task={task}
                        project={task.projectId ? projectMap.get(task.projectId) : undefined}
                        topics={topicMap}
                        onEdit={() => openEditTask(task)}
                        onMoveStatus={(status) => moveTaskToColumn(task.id, status)}
                        onPostponeTomorrow={() => postponeToTomorrow(task.id)}
                        onDragStart={(id) => setDragTaskId(id)}
                        onDragEnd={() => {
                          setDragTaskId(null)
                          setDragOverColumn(null)
                        }}
                      />
                    ))}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      ) : filteredTasks.length === 0 ? (
        <Card accent>
          <p className="text-sm text-fg-2">{t.planning.empty}</p>
        </Card>
      ) : (
        <Card accent>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted">
                  <th className="py-2 pr-3 font-medium">Action</th>
                  <th className="px-3 py-2 font-medium">Projet / Portée</th>
                  <th className="px-3 py-2 font-medium">Statut</th>
                  <th className="px-3 py-2 font-medium">Priorité</th>
                  <th className="px-3 py-2 font-medium">Importance</th>
                  <th className="pl-3 py-2 font-medium">Échéance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredTasks.map((task) => {
                  const done = task.columnStatus === 'done'
                  const project = task.projectId ? projectMap.get(task.projectId) : undefined
                  const overdue = !done && isDuePast(task.dueDate, task.dueTime, now)
                  return (
                    <tr key={task.id} className="hover:bg-surface-2/60">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={done ? 'Rouvrir la tâche' : 'Marquer comme terminée'}
                            onClick={() => moveTaskToColumn(task.id, done ? 'todo' : 'done')}
                            className="shrink-0 text-muted hover:text-pink"
                          >
                            {done ? (
                              <CheckCircle2
                                size={17}
                                aria-hidden
                                className="text-[color:var(--tk-status-good)]"
                              />
                            ) : (
                              <Circle size={17} aria-hidden />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditTask(task)}
                            className={cx(
                              'min-w-0 text-left font-medium hover:text-pink',
                              done ? 'line-through text-muted' : 'text-fg',
                            )}
                          >
                            {task.title}
                          </button>
                          {task.checklist.length > 0 ? (
                            <span className="shrink-0 text-[11px] text-muted tk-tabular">
                              ({task.checklist.filter((c) => c.done).length}/{task.checklist.length}
                              )
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {project ? (
                          <Link
                            href={`/projects/${project.id}`}
                            className="inline-flex items-center gap-1.5 text-fg hover:text-pink"
                          >
                            <span
                              aria-hidden
                              className="size-2 rounded-full"
                              style={{ backgroundColor: project.color }}
                            />
                            {project.name}
                          </Link>
                        ) : (
                          <span className="text-muted">Transverse autonome</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          aria-label={`Statut : ${task.title}`}
                          value={task.columnStatus}
                          onChange={(e) =>
                            moveTaskToColumn(task.id, e.target.value as TaskColumnStatus)
                          }
                          className="h-7 rounded border border-border-strong bg-surface-2 px-2 text-xs text-fg"
                        >
                          {TASK_COLUMN_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {t.tasks.statuses[status]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cx(
                            'inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium',
                            PRIORITY_TONE[task.priority],
                          )}
                        >
                          {t.tasks.priorities[task.priority]}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-fg-2">
                        {t.tasks.importance[task.importance]}
                      </td>
                      <td
                        className={cx(
                          'pl-3 py-2.5 text-xs tk-tabular',
                          overdue ? 'font-semibold text-danger' : 'text-muted',
                        )}
                      >
                        {formatDue(task.dueDate, task.dueTime)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <TaskDialog
        open={isDialogOpen}
        onClose={closeDialog}
        task={editingTask}
        defaultColumnStatus={defaultColumn}
        defaultProjectId={
          scopeFilter !== 'all' && scopeFilter !== 'standalone' ? scopeFilter : null
        }
        projects={projects}
        topics={topics}
      />
    </>
  )
}

function KanbanTaskCard({
  task,
  now,
  project,
  topics,
  onEdit,
  onMoveStatus,
  onPostponeTomorrow,
  onDragStart,
  onDragEnd,
}: {
  task: TaskSummary
  now: number
  project: ProjectSummary | undefined
  topics: ReadonlyMap<string, TransverseTopicSummary>
  onEdit: () => void
  onMoveStatus: (status: TaskColumnStatus) => void
  onPostponeTomorrow: () => void
  onDragStart: (id: string) => void
  onDragEnd: () => void
}) {
  const t = useT()
  const done = task.columnStatus === 'done'
  const overdue = !done && isDuePast(task.dueDate, task.dueTime, now)
  const doneSubtasks = task.checklist.filter((c) => c.done).length

  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/task-id', task.id)
        e.dataTransfer.effectAllowed = 'move'
        onDragStart(task.id)
      }}
      onDragEnd={onDragEnd}
      className="tk-card cursor-grab p-3 active:cursor-grabbing"
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          aria-label={done ? 'Rouvrir la tâche' : 'Marquer comme terminée'}
          onClick={() => onMoveStatus(done ? 'todo' : 'done')}
          className="mt-0.5 shrink-0 text-muted hover:text-pink"
        >
          {done ? (
            <CheckCircle2 size={16} aria-hidden className="text-[color:var(--tk-status-good)]" />
          ) : (
            <Circle size={16} aria-hidden />
          )}
        </button>
        <button
          type="button"
          onClick={onEdit}
          className={cx(
            'min-w-0 flex-1 text-left text-sm font-medium hover:text-pink',
            done ? 'line-through text-muted' : 'text-fg',
          )}
        >
          {task.title}
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {project ? (
          <span className="inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-fg-2">
            <span
              aria-hidden
              className="size-1.5 rounded-full"
              style={{ backgroundColor: project.color }}
            />
            {project.code || project.name}
          </span>
        ) : (
          <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted">
            Transverse
          </span>
        )}

        <span
          className={cx(
            'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
            PRIORITY_TONE[task.priority],
          )}
        >
          {t.tasks.priorities[task.priority]}
        </span>

        {task.importance === 3 ? (
          <span className="rounded border border-violet/40 px-1.5 py-0.5 text-[10px] font-semibold text-violet">
            Critique
          </span>
        ) : null}
      </div>

      {task.waitingOn && task.columnStatus === 'waiting' ? (
        <p className="mt-1.5 text-[11px] text-amber-400">En attente : {task.waitingOn}</p>
      ) : null}

      {task.topicIds.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {task.topicIds.map((topicId) => {
            const topic = topics.get(topicId)
            if (!topic) return null
            return (
              <span
                key={topicId}
                className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted"
              >
                <span
                  aria-hidden
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: topic.color }}
                />
                {topic.name}
              </span>
            )
          })}
        </div>
      ) : null}

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2 text-[11px] text-muted">
        <div className="flex items-center gap-2">
          {task.dueDate ? (
            <span
              className={cx(
                'inline-flex items-center gap-1 tk-tabular',
                overdue && 'font-semibold text-danger',
              )}
            >
              <Calendar size={11} aria-hidden />
              {formatDue(task.dueDate, task.dueTime)}
            </span>
          ) : null}
          {task.checklist.length > 0 ? (
            <span className="tk-tabular">
              ✓ {doneSubtasks}/{task.checklist.length}
            </span>
          ) : null}
          {task.sourceNoteId ? (
            <Link
              href={`/notes?id=${task.sourceNoteId}`}
              aria-label="Note d’origine"
              className="inline-flex items-center text-teal hover:underline"
            >
              <ExternalLink size={11} aria-hidden />
            </Link>
          ) : null}
          {!done ? (
            <button
              type="button"
              onClick={onPostponeTomorrow}
              title="Reporter l’échéance à demain"
              aria-label={`Reporter à demain : ${task.title}`}
              className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] hover:bg-surface-2 hover:text-pink"
            >
              <CalendarPlus size={11} aria-hidden />
              <span>+1j</span>
            </button>
          ) : null}
        </div>
        <select
          aria-label={`Statut : ${task.title}`}
          value={task.columnStatus}
          onChange={(e) => onMoveStatus(e.target.value as TaskColumnStatus)}
          className="h-6 rounded border border-border bg-surface-2 px-1.5 text-[11px] text-fg-2"
        >
          {TASK_COLUMN_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.tasks.statuses[status]}
            </option>
          ))}
        </select>
      </div>
    </li>
  )
}
