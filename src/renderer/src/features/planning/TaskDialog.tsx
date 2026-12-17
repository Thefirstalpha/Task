import { CheckSquare, ExternalLink, Plus, Square, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'wouter'
import { addDaysIso, isValidIsoTime, todayIsoDate } from '@shared/dates'
import {
  TASK_COLUMN_STATUSES,
  TASK_COMMENT_MAX_CHARS,
  TASK_PRIORITIES,
  type ProjectSummary,
  type TaskColumnStatus,
  type TaskPriority,
  type TaskSummary,
  type TransverseTopicSummary,
} from '@shared/workspace/model'
import { PropertiesPanel } from '../../components/PropertiesPanel'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { useT } from '../../i18n'
import { cx } from '../../lib/cx'
import { clearDraft, useDraftField } from '../../lib/form-draft'
import { useWorkspaceMutation, workspaceErrorCode } from '../../lib/workspace'
import { TaskComments } from './TaskComments'

interface TaskDialogProps {
  open: boolean
  onClose: () => void
  task: TaskSummary | null
  defaultColumnStatus?: TaskColumnStatus
  defaultProjectId?: string | null
  projects: readonly ProjectSummary[]
  topics: readonly TransverseTopicSummary[]
}

export function TaskDialog({
  open,
  onClose,
  task,
  defaultColumnStatus = 'todo',
  defaultProjectId = null,
  projects,
  topics,
}: TaskDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={task ? 'Détail de la tâche' : 'Nouvelle tâche'}
      subtitle={
        task
          ? 'Modifie la priorité, l’échéance, les sous-tâches ou le rattachement.'
          : 'Tâche rattachée à un projet ou action transverse autonome.'
      }
    >
      {open ? (
        <TaskDialogBody
          key={task?.id ?? `new-${defaultColumnStatus}-${defaultProjectId ?? 'none'}`}
          task={task}
          defaultColumnStatus={defaultColumnStatus}
          defaultProjectId={defaultProjectId}
          projects={projects}
          topics={topics}
          onClose={onClose}
        />
      ) : null}
    </Dialog>
  )
}

function TaskDialogBody({
  task,
  defaultColumnStatus,
  defaultProjectId,
  projects,
  topics,
  onClose,
}: {
  task: TaskSummary | null
  defaultColumnStatus: TaskColumnStatus
  defaultProjectId: string | null
  projects: readonly ProjectSummary[]
  topics: readonly TransverseTopicSummary[]
  onClose: () => void
}) {
  const t = useT()
  const createTask = useWorkspaceMutation('taskCreate')
  const updateTask = useWorkspaceMutation('taskUpdate')
  const deleteTask = useWorkspaceMutation('taskDelete')
  const addChecklist = useWorkspaceMutation('taskChecklistAdd')
  const toggleChecklist = useWorkspaceMutation('taskChecklistToggle')
  const deleteChecklist = useWorkspaceMutation('taskChecklistDelete')

  // Brouillon conservé si le dialogue se ferme sans validation.
  const draftKey = `task:${task?.id ?? 'new'}`
  const [title, setTitle] = useDraftField(draftKey, 'title', task?.title ?? '')
  const [description, setDescription] = useDraftField(
    draftKey,
    'description',
    task?.description ?? '',
  )
  const [projectId, setProjectId] = useDraftField<string>(
    draftKey,
    'projectId',
    task?.projectId ?? defaultProjectId ?? '',
  )
  const [columnStatus, setColumnStatus] = useDraftField<TaskColumnStatus>(
    draftKey,
    'columnStatus',
    task?.columnStatus ?? defaultColumnStatus,
  )
  const [priority, setPriority] = useDraftField<TaskPriority>(
    draftKey,
    'priority',
    task?.priority ?? 'medium',
  )
  const [importance, setImportance] = useDraftField<1 | 2 | 3>(
    draftKey,
    'importance',
    task?.importance ?? 2,
  )
  const [dueDate, setDueDate] = useDraftField(draftKey, 'dueDate', task?.dueDate ?? '')
  const [dueTime, setDueTime] = useDraftField(draftKey, 'dueTime', task?.dueTime ?? '')
  const [waitingOn, setWaitingOn] = useDraftField(draftKey, 'waitingOn', task?.waitingOn ?? '')
  const [topicIds, setTopicIds] = useDraftField<string[]>(
    draftKey,
    'topicIds',
    task?.topicIds ?? [],
  )
  const [closingComment, setClosingComment] = useDraftField(draftKey, 'closingComment', '')
  // Le motif n'est proposé qu'au moment où l'on ferme une tâche existante.
  const closing = task !== null && task.columnStatus !== 'done' && columnStatus === 'done'
  const [newSubtaskLabel, setNewSubtaskLabel] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const toggleTopic = (id: string) => {
    setTopicIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) return
    setErrorMsg(null)
    try {
      const normalizedProjectId = projectId || null
      const normalizedDueDate = dueDate.trim() || null
      // Une heure sans date n'a pas de sens : elle est ignorée.
      const normalizedDueTime = normalizedDueDate && isValidIsoTime(dueTime) ? dueTime : null
      if (task) {
        await updateTask.mutateAsync({
          id: task.id,
          projectId: normalizedProjectId,
          title: title.trim(),
          description: description.trim(),
          columnStatus,
          priority,
          importance,
          dueDate: normalizedDueDate,
          dueTime: normalizedDueTime,
          waitingOn: waitingOn.trim(),
          topicIds,
          ...(closing && closingComment.trim() ? { closingComment: closingComment.trim() } : {}),
        })
      } else {
        await createTask.mutateAsync({
          projectId: normalizedProjectId,
          title: title.trim(),
          description: description.trim(),
          columnStatus,
          priority,
          importance,
          dueDate: normalizedDueDate,
          dueTime: normalizedDueTime,
          waitingOn: waitingOn.trim(),
          topicIds,
        })
      }
      clearDraft(draftKey)
      onClose()
    } catch (error) {
      setErrorMsg(t.errors[workspaceErrorCode(error)])
    }
  }

  const handleAddChecklist = async () => {
    if (!task || !newSubtaskLabel.trim()) return
    await addChecklist.mutateAsync({ taskId: task.id, label: newSubtaskLabel.trim() })
    setNewSubtaskLabel('')
  }

  const handleDelete = async () => {
    if (!task) return
    await deleteTask.mutateAsync({ id: task.id })
    clearDraft(draftKey)
    onClose()
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-3.5">
      <label className="grid min-w-0 gap-1 text-xs font-medium text-fg-2">
        Intitulé
        <input
          required
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ex. Valider la note de cadrage avec Paul"
          className="h-9 rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-xs font-medium text-fg-2">
          Projet (ou transverse autonome)
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="h-9 w-full min-w-0 rounded-md border border-border-strong bg-surface-2 px-2.5 text-sm text-fg"
          >
            <option value="">Transverse autonome (aucun projet)</option>
            {projects
              .filter((p) => p.status !== 'archived' || p.id === task?.projectId)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>

        <label className="grid min-w-0 gap-1 text-xs font-medium text-fg-2">
          Statut
          <select
            value={columnStatus}
            onChange={(e) => setColumnStatus(e.target.value as TaskColumnStatus)}
            className="h-9 w-full min-w-0 rounded-md border border-border-strong bg-surface-2 px-2.5 text-sm text-fg"
          >
            {TASK_COLUMN_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t.tasks.statuses[status]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {closing ? (
        <label className="grid min-w-0 gap-1 text-xs font-medium text-fg-2">
          Motif de fermeture (optionnel)
          <textarea
            rows={2}
            value={closingComment}
            maxLength={TASK_COMMENT_MAX_CHARS}
            onChange={(e) => setClosingComment(e.target.value)}
            placeholder="Pourquoi la tâche est-elle fermée ? Il rejoindra le suivi."
            className="min-w-0 resize-y rounded-md border border-border-strong bg-surface-2 px-2.5 py-1.5 text-sm text-fg"
          />
        </label>
      ) : null}

      {/* L'échéance (date + heure) occupe deux colonnes : un champ date a une largeur minimale. */}
      <div className="grid items-start gap-3 sm:grid-cols-4">
        <label className="grid min-w-0 gap-1 text-xs font-medium text-fg-2">
          Priorité
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="h-9 w-full min-w-0 rounded-md border border-border-strong bg-surface-2 px-2.5 text-sm text-fg"
          >
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {t.tasks.priorities[p]}
              </option>
            ))}
          </select>
        </label>

        <label className="grid min-w-0 gap-1 text-xs font-medium text-fg-2">
          Importance
          <select
            value={importance}
            onChange={(e) => setImportance(Number(e.target.value) as 1 | 2 | 3)}
            className="h-9 w-full min-w-0 rounded-md border border-border-strong bg-surface-2 px-2.5 text-sm text-fg"
          >
            <option value={1}>1 — {t.tasks.importance[1]}</option>
            <option value={2}>2 — {t.tasks.importance[2]}</option>
            <option value={3}>3 — {t.tasks.importance[3]}</option>
          </select>
        </label>

        <div className="grid min-w-0 gap-1 text-xs font-medium text-fg-2 sm:col-span-2">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,7.5rem)] gap-2">
            <label className="grid min-w-0 gap-1">
              Échéance
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-9 w-full min-w-0 rounded-md border border-border-strong bg-surface-2 px-2.5 text-sm text-fg"
              />
            </label>
            <label className="grid min-w-0 gap-1">
              Heure limite
              <input
                type="time"
                aria-label="Heure limite"
                value={dueTime}
                disabled={!dueDate}
                onChange={(e) => setDueTime(e.target.value)}
                className="h-9 w-full min-w-0 rounded-md border border-border-strong bg-surface-2 px-2.5 text-sm text-fg disabled:opacity-50"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setDueDate(todayIsoDate())}
              className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] text-fg-2 hover:border-pink hover:text-fg"
            >
              Aujourd’hui
            </button>
            <button
              type="button"
              onClick={() => setDueDate(addDaysIso(todayIsoDate(), 1))}
              className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] text-fg-2 hover:border-pink hover:text-fg"
            >
              Demain
            </button>
            <button
              type="button"
              onClick={() => setDueDate(addDaysIso(todayIsoDate(), 7))}
              className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] text-fg-2 hover:border-pink hover:text-fg"
            >
              +7 j
            </button>
            {dueDate ? (
              <button
                type="button"
                onClick={() => {
                  setDueDate('')
                  setDueTime('')
                }}
                className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted hover:text-danger"
              >
                Effacer
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <label className="grid min-w-0 gap-1 text-xs font-medium text-fg-2">
        En attente de (optionnel)
        <input
          value={waitingOn}
          onChange={(e) => setWaitingOn(e.target.value)}
          placeholder="Ex. Retour client, validation sécurité…"
          className="h-9 rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
        />
      </label>

      <label className="grid min-w-0 gap-1 text-xs font-medium text-fg-2">
        Précisions / contexte
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Détails complémentaires…"
          className="rounded-md border border-border-strong bg-surface-2 px-3 py-2 text-sm text-fg"
        />
      </label>

      {topics.length > 0 ? (
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-fg-2">Axes transverses</span>
          <div className="flex flex-wrap gap-1.5">
            {topics
              .filter((topic) => !topic.archived)
              .map((topic) => {
                const active = topicIds.includes(topic.id)
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => toggleTopic(topic.id)}
                    className={cx(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
                      active
                        ? 'border-pink bg-surface-2 text-fg'
                        : 'border-border text-muted hover:text-fg',
                    )}
                  >
                    <span
                      aria-hidden
                      className="size-2 rounded-full"
                      style={{ backgroundColor: topic.color }}
                    />
                    {topic.name}
                  </button>
                )
              })}
          </div>
        </div>
      ) : null}

      {task ? (
        <div className="rounded-lg border border-border bg-surface-2 p-3">
          <PropertiesPanel entityKind="task" entityId={task.id} />
        </div>
      ) : null}

      {task ? (
        <div className="rounded-lg border border-border bg-surface-2 p-3">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-fg-2">
            <span>
              Sous-tâches ({task.checklist.filter((c) => c.done).length}/{task.checklist.length})
            </span>
          </div>
          {task.checklist.length > 0 ? (
            <ul className="mb-2.5 grid gap-1.5">
              {task.checklist.map((item) => (
                <li key={item.id} className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    aria-label={item.done ? `Décocher ${item.label}` : `Cocher ${item.label}`}
                    onClick={() =>
                      void toggleChecklist.mutateAsync({ id: item.id, done: !item.done })
                    }
                    className="text-muted hover:text-pink"
                  >
                    {item.done ? (
                      <CheckSquare size={15} className="text-[color:var(--tk-status-good)]" />
                    ) : (
                      <Square size={15} />
                    )}
                  </button>
                  <span className={cx('flex-1', item.done && 'line-through text-muted')}>
                    {item.label}
                  </span>
                  <button
                    type="button"
                    aria-label={`Supprimer sous-tâche ${item.label}`}
                    onClick={() => void deleteChecklist.mutateAsync({ id: item.id })}
                    className="text-muted hover:text-danger"
                  >
                    <Trash2 size={13} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex gap-2">
            <input
              value={newSubtaskLabel}
              onChange={(e) => setNewSubtaskLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void handleAddChecklist()
                }
              }}
              placeholder="Ajouter une sous-tâche…"
              className="h-8 min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-2.5 text-xs text-fg"
            />
            <Button
              variant="secondary"
              disabled={!newSubtaskLabel.trim()}
              onClick={() => void handleAddChecklist()}
            >
              <Plus size={13} aria-hidden />
              Ajouter
            </Button>
          </div>
        </div>
      ) : null}

      {task ? (
        <div className="rounded-lg border border-border bg-surface-2 p-3">
          <TaskComments taskId={task.id} />
        </div>
      ) : null}

      {task && (task.sourceNoteId || (task.sourceEventId && task.projectId)) ? (
        <div className="flex flex-wrap gap-3 text-xs">
          {task.sourceNoteId ? (
            <Link
              href={`/notes?id=${task.sourceNoteId}`}
              onClick={onClose}
              className="inline-flex items-center gap-1 text-teal hover:underline"
            >
              <ExternalLink size={12} aria-hidden />
              Voir la note d’origine
            </Link>
          ) : null}
          {task.sourceEventId && task.projectId ? (
            <Link
              href={`/projects/${task.projectId}`}
              onClick={onClose}
              className="inline-flex items-center gap-1 text-pink hover:underline"
            >
              <ExternalLink size={12} aria-hidden />
              Voir le projet d’origine
            </Link>
          ) : null}
        </div>
      ) : null}

      {errorMsg ? <p className="text-xs text-danger">{errorMsg}</p> : null}

      <div className="flex items-center justify-between gap-2 pt-2">
        {task ? (
          <Button variant="ghost" onClick={() => void handleDelete()}>
            <Trash2 size={14} aria-hidden />
            Supprimer
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              clearDraft(draftKey)
              onClose()
            }}
          >
            Annuler
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={!title.trim() || createTask.isPending || updateTask.isPending}
          >
            {task ? 'Enregistrer' : 'Créer la tâche'}
          </Button>
        </div>
      </div>
    </form>
  )
}
