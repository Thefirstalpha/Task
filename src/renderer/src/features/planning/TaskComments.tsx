import { MessageSquarePlus, Trash2 } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import { TASK_COMMENT_MAX_CHARS, type TaskComment } from '@shared/workspace/model'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n'
import { useWorkspaceMutation, useWorkspaceQuery, workspaceErrorCode } from '../../lib/workspace'

const DATE_TIME = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })

/** La réponse est validée côté `data-service`, mais une valeur inattendue ne doit pas casser l'écran. */
function asComments(value: unknown): TaskComment[] {
  return Array.isArray(value) ? (value as TaskComment[]) : []
}

/**
 * Journal de suivi d'une tâche (ADR-035) : commentaires datés, du plus récent au plus ancien.
 * Pas de `<form>` : le bloc est rendu dans le formulaire de la tâche, qui ne doit pas être soumis.
 */
export function TaskComments({ taskId }: { taskId: string }) {
  const t = useT()
  const query = useWorkspaceQuery('taskCommentsList', { taskId })
  const add = useWorkspaceMutation('taskCommentAdd')
  const remove = useWorkspaceMutation('taskCommentDelete')
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)

  const comments = asComments(query.data)
  const canSubmit = body.trim() !== '' && !add.isPending

  const submit = async () => {
    if (!canSubmit) return
    setError(null)
    try {
      await add.mutateAsync({ taskId, body: body.trim() })
      setBody('')
    } catch (caught) {
      setError(t.errors[workspaceErrorCode(caught)])
    }
  }

  // Ctrl/⌘ + Entrée publie ; Entrée seule garde le retour à la ligne.
  const submitOnShortcut = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
    event.preventDefault()
    void submit()
  }

  return (
    <section aria-label="Suivi" className="grid gap-2">
      <h3 className="text-xs font-semibold text-fg-2">Suivi ({comments.length})</h3>

      <div className="grid gap-1.5">
        <textarea
          aria-label="Nouveau commentaire"
          rows={2}
          value={body}
          maxLength={TASK_COMMENT_MAX_CHARS}
          placeholder="Où en est-on ? (Ctrl + Entrée pour publier)"
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={submitOnShortcut}
          className="min-w-0 resize-y rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-fg"
        />
        <div className="flex justify-end">
          <Button variant="secondary" disabled={!canSubmit} onClick={() => void submit()}>
            <MessageSquarePlus size={13} aria-hidden />
            Commenter
          </Button>
        </div>
      </div>

      {comments.length > 0 ? (
        <ol className="grid gap-2 border-l border-border pl-3">
          {comments.map((comment) => (
            <li key={comment.id} className="grid gap-0.5 text-xs">
              <div className="flex items-center gap-2">
                <time dateTime={comment.createdAt} className="text-[11px] text-muted">
                  {DATE_TIME.format(new Date(comment.createdAt))}
                </time>
                {comment.kind === 'closing' ? (
                  <span className="rounded-full border border-border-strong px-1.5 text-[10px] font-medium text-fg-2">
                    Fermeture
                  </span>
                ) : null}
                <button
                  type="button"
                  aria-label={`Supprimer le commentaire du ${DATE_TIME.format(new Date(comment.createdAt))}`}
                  onClick={() => void remove.mutateAsync({ id: comment.id })}
                  className="ml-auto text-muted hover:text-danger"
                >
                  <Trash2 size={12} aria-hidden />
                </button>
              </div>
              <p className="min-w-0 break-words whitespace-pre-wrap text-fg">{comment.body}</p>
            </li>
          ))}
        </ol>
      ) : null}

      {error || remove.error ? (
        <p role="alert" className="text-xs text-danger">
          {error ?? t.errors[workspaceErrorCode(remove.error)]}
        </p>
      ) : null}
    </section>
  )
}
