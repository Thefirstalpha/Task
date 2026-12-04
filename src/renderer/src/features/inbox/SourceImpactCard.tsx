import { Check, Loader2, Sparkles, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { AiChatPlan } from '@shared/ai/model'
import type { ProjectSummary, SourceItemSummary } from '@shared/workspace/model'
import { DocUpdatePreview } from '../../components/AiOperationView'
import { MarkdownView } from '../../components/MarkdownView'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { describeAiOperation } from '../../lib/ai-operations'
import { useWorkspaceMutation, useWorkspaceQuery } from '../../lib/workspace'

/** État de la demande de post-actions en cours pour une source (porté par la page d'ingestion). */
export interface ImpactRunState {
  running: boolean
  error: string | null
  notice: string | null
}

/** La réponse est validée côté `data-service`, mais une valeur inattendue ne doit pas casser l'écran. */
function asPlan(value: unknown): AiChatPlan | null {
  if (!value || typeof value !== 'object') return null
  return Array.isArray((value as Partial<AiChatPlan>).operations) ? (value as AiChatPlan) : null
}

/**
 * Post-actions d'une source validée (ADR-028) : répercussions proposées par l'IA sur la
 * documentation, les tâches et les notes des projets concernés, appliquées après sélection.
 */
export function SourceImpactCard({
  source,
  projects,
  aiReady,
  run,
  onRequest,
}: {
  source: SourceItemSummary
  projects: readonly ProjectSummary[]
  aiReady: boolean
  run: ImpactRunState | undefined
  onRequest: () => void
}) {
  const impactQuery = useWorkspaceQuery('sourceImpactGet', { sourceId: source.id })
  const tasksQuery = useWorkspaceQuery('tasksList', { includeDone: false })
  const apply = useWorkspaceMutation('aiChatApply')
  const discard = useWorkspaceMutation('sourceImpactDelete')
  const [unchecked, setUnchecked] = useState<ReadonlySet<number>>(new Set())
  const [result, setResult] = useState<string | null>(null)
  const [applyError, setApplyError] = useState<string | null>(null)

  const projectNames = useMemo(
    () => new Map(projects.map((project) => [project.id, project.name])),
    [projects],
  )
  const taskNames = useMemo(
    () => new Map((tasksQuery.data ?? []).map((task) => [task.id, task.title])),
    [tasksQuery.data],
  )

  const plan = asPlan(impactQuery.data)
  const running = run?.running ?? false
  const canRequest = aiReady && source.status === 'processed' && !running
  if (!plan && !running && !run?.error && !run?.notice && !result && !canRequest) return null

  const selected = plan ? plan.operations.filter((_, index) => !unchecked.has(index)) : []

  const applySelected = async () => {
    if (!plan || selected.length === 0) return
    setApplyError(null)
    try {
      const outcome = await apply.mutateAsync({ operations: selected })
      await discard.mutateAsync({ sourceId: source.id })
      const docs = outcome.createdDocPageIds.length + outcome.updatedDocPageIds.length
      setResult(
        `Répercussions appliquées : ${docs} page(s) de documentation, ${outcome.createdTaskIds.length} tâche(s) créée(s), ${outcome.updatedTaskIds.length} modifiée(s), ${outcome.completedTaskIds.length} terminée(s), ${outcome.noteIds.length} note(s), ${outcome.propertyIds.length} propriété(s).`,
      )
      setUnchecked(new Set())
    } catch {
      setApplyError('L’application des répercussions a échoué : rien n’a été modifié.')
    }
  }

  const dismiss = async () => {
    await discard.mutateAsync({ sourceId: source.id })
    setUnchecked(new Set())
  }

  return (
    <Card
      accent
      title="Répercussions (post-actions)"
      subtitle="Mises à jour proposées pour la documentation, les tâches et les notes des projets où la source est classée. Rien n’est appliqué sans ta validation."
      actions={
        canRequest ? (
          <Button
            onClick={() => {
              setResult(null)
              onRequest()
            }}
            title="Transmet la source, sa fiche et le contenu des projets concernés au fournisseur IA configuré."
          >
            <Sparkles size={14} aria-hidden />
            {plan ? 'Relancer les répercussions' : 'Proposer les répercussions'}
          </Button>
        ) : null
      }
    >
      {running ? (
        <p className="flex items-center gap-2 text-xs text-fg-2" role="status">
          <Loader2 size={14} className="animate-spin" aria-hidden />
          Recherche des répercussions sur la documentation et les tâches…
        </p>
      ) : null}
      {run?.error ? (
        <p role="alert" className="mb-2 text-xs text-danger">
          {run.error}
        </p>
      ) : null}
      {run?.notice && !plan ? <p className="text-xs text-fg-2">{run.notice}</p> : null}
      {result ? (
        <p role="status" className="mb-2 text-xs text-fg-2">
          {result}
        </p>
      ) : null}
      {applyError ? (
        <p role="alert" className="mb-2 text-xs text-danger">
          {applyError}
        </p>
      ) : null}

      {plan && !running ? (
        <div className="grid gap-3">
          {plan.summary ? <MarkdownView content={plan.summary} /> : null}
          {plan.operations.length === 0 ? (
            <p className="text-xs text-muted">Aucune répercussion proposée.</p>
          ) : (
            <ul className="grid gap-1.5">
              {plan.operations.map((op, index) => {
                const label = describeAiOperation(op, projectNames, taskNames)
                return (
                  <li key={index} className="flex items-start gap-2 text-xs text-fg-2">
                    <input
                      aria-label={label}
                      type="checkbox"
                      checked={!unchecked.has(index)}
                      onChange={(event) =>
                        setUnchecked((prev) => {
                          const next = new Set(prev)
                          if (event.target.checked) next.delete(index)
                          else next.add(index)
                          return next
                        })
                      }
                      className="mt-0.5 accent-pink"
                    />
                    <div className="grid min-w-0 flex-1 gap-1">
                      <span>{label}</span>
                      {op.kind === 'update_doc_page' ? <DocUpdatePreview op={op} /> : null}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => void dismiss()} disabled={discard.isPending}>
              <Trash2 size={14} aria-hidden />
              Écarter
            </Button>
            {plan.operations.length > 0 ? (
              <Button
                variant="primary"
                disabled={selected.length === 0 || apply.isPending}
                onClick={() => void applySelected()}
              >
                <Check size={14} aria-hidden />
                Appliquer la sélection ({selected.length})
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </Card>
  )
}
