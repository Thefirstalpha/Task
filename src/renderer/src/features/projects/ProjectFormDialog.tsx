import { useId, useState } from 'react'
import {
  PROJECT_STATUSES,
  type ProjectStatus,
  type ProjectSummary,
  type TransverseTopicSummary,
} from '@shared/workspace/model'
import { PALETTE } from '@shared/workspace/palette'
import { Button } from '../../components/ui/Button'
import { ColorPicker } from '../../components/ui/ColorPicker'
import { Dialog } from '../../components/ui/Dialog'
import { TopicPicker } from '../../components/ui/TopicPicker'
import { useT } from '../../i18n'
import { clearDraft, useDraftField } from '../../lib/form-draft'
import { useWorkspaceMutation, workspaceErrorCode } from '../../lib/workspace'

interface ProjectFormDialogProps {
  open: boolean
  onClose: () => void
  project?: ProjectSummary | null
  topics: readonly TransverseTopicSummary[]
  onSaved?: (id: string) => void
}

export function ProjectFormDialog({
  open,
  onClose,
  project,
  topics,
  onSaved,
}: ProjectFormDialogProps) {
  const t = useT()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={project ? t.projects.editProject : t.projects.newProject}
    >
      {open ? (
        <ProjectForm
          key={project?.id ?? 'new'}
          onClose={onClose}
          project={project}
          topics={topics}
          onSaved={onSaved}
        />
      ) : null}
    </Dialog>
  )
}

function ProjectForm({ onClose, project, topics, onSaved }: Omit<ProjectFormDialogProps, 'open'>) {
  const t = useT()
  const baseId = useId()
  const isEditing = Boolean(project)

  // Brouillon conservé si le dialogue se ferme sans validation.
  const draftKey = `project:${project?.id ?? 'new'}`
  const [name, setName] = useDraftField(draftKey, 'name', project?.name ?? '')
  const [code, setCode] = useDraftField(draftKey, 'code', project?.code ?? '')
  const [aliasesText, setAliasesText] = useDraftField(
    draftKey,
    'aliases',
    project?.aliases.join(', ') ?? '',
  )
  const [description, setDescription] = useDraftField(
    draftKey,
    'description',
    project?.description ?? '',
  )
  const [status, setStatus] = useDraftField<ProjectStatus>(
    draftKey,
    'status',
    project?.status ?? 'active',
  )
  const [color, setColor] = useDraftField<string>(draftKey, 'color', project?.color ?? PALETTE[0])
  const [topicIds, setTopicIds] = useDraftField<string[]>(
    draftKey,
    'topicIds',
    project?.topicIds ?? [],
  )
  const [error, setError] = useState<string | null>(null)

  const createProject = useWorkspaceMutation('projectCreate')
  const updateProject = useWorkspaceMutation('projectUpdate')
  const busy = createProject.isPending || updateProject.isPending

  const submit = async () => {
    const trimmed = name.trim()
    if (!trimmed) return
    setError(null)
    const aliases = aliasesText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)

    try {
      if (project) {
        await updateProject.mutateAsync({
          id: project.id,
          name: trimmed,
          code: code.trim(),
          aliases,
          description: description.trim(),
          status,
          color,
          topicIds,
        })
        onSaved?.(project.id)
      } else {
        const created = await createProject.mutateAsync({
          name: trimmed,
          code: code.trim(),
          aliases,
          description: description.trim(),
          status,
          color,
          topicIds,
        })
        onSaved?.(created.id)
      }
      clearDraft(draftKey)
      onClose()
    } catch (failure) {
      setError(t.errors[workspaceErrorCode(failure)])
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
      className="flex flex-col gap-4"
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
        <div>
          <label htmlFor={`${baseId}-name`} className="mb-1 block text-xs font-medium text-fg-2">
            {t.projects.fields.name}
          </label>
          <input
            id={`${baseId}-name`}
            required
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ex. Migration IAM, Refonte Portail…"
            className="h-9 w-full rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
          />
        </div>
        <div>
          <label htmlFor={`${baseId}-code`} className="mb-1 block text-xs font-medium text-fg-2">
            {t.projects.fields.code}
          </label>
          <input
            id={`${baseId}-code`}
            maxLength={16}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="IAM"
            className="h-9 w-full rounded-md border border-border-strong bg-surface-2 px-3 text-sm uppercase text-fg"
          />
        </div>
      </div>

      <div>
        <label htmlFor={`${baseId}-aliases`} className="mb-1 block text-xs font-medium text-fg-2">
          {t.projects.fields.aliases}
        </label>
        <input
          id={`${baseId}-aliases`}
          value={aliasesText}
          onChange={(event) => setAliasesText(event.target.value)}
          placeholder="Okta, SSO, Jean-Marc, ticket-iam…"
          className="h-9 w-full rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
        />
      </div>

      <div>
        <label htmlFor={`${baseId}-desc`} className="mb-1 block text-xs font-medium text-fg-2">
          {t.projects.fields.description}
        </label>
        <textarea
          id={`${baseId}-desc`}
          rows={3}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className="w-full rounded-md border border-border-strong bg-surface-2 p-2.5 text-sm text-fg"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${baseId}-status`} className="mb-1 block text-xs font-medium text-fg-2">
            {t.projects.fields.status}
          </label>
          <select
            id={`${baseId}-status`}
            value={status}
            onChange={(event) => setStatus(event.target.value as ProjectStatus)}
            className="h-9 w-full rounded-md border border-border-strong bg-surface-2 px-2.5 text-sm text-fg"
          >
            {PROJECT_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t.projects.statuses[value]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className="mb-1.5 block text-xs font-medium text-fg-2">
            {t.projects.fields.color}
          </span>
          <ColorPicker value={color} onChange={setColor} label={t.projects.fields.color} />
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-medium text-fg-2">
          {t.projects.fields.topics}
        </span>
        <TopicPicker topics={topics} selectedIds={topicIds} onChange={setTopicIds} />
      </div>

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
        <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
          {isEditing ? 'Enregistrer' : 'Créer le projet'}
        </Button>
      </div>
    </form>
  )
}
