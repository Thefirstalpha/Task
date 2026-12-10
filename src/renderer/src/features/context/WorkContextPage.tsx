import { FilePlus2, Pencil, ShieldCheck, X } from 'lucide-react'
import { useState } from 'react'
import { WORK_CONTEXT_MAX_CHARS, type WorkContext } from '@shared/work-context'
import { MarkdownView } from '../../components/MarkdownView'
import { RichMarkdownEditor } from '../../components/RichMarkdownEditor'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { useAiConfig } from '../../lib/ai'
import { cx } from '../../lib/cx'
import { clearDraft, useDraftField } from '../../lib/form-draft'
import { useWorkspaceMutation, useWorkspaceQuery } from '../../lib/workspace'
import { WORK_CONTEXT_TEMPLATE } from './work-context-template'

const DRAFT_KEY = 'work-context'

const AI_USES =
  'tri des sources, fiche d’extraction, répercussions, bulle IA, briefing du jour, rappels, documentation et reformatage des notes'

function providerHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host
  } catch {
    return baseUrl
  }
}

/** Ce qui part vers l'IA, et vers où : affiché en permanence sur la page. */
function TransmissionNotice() {
  const config = useAiConfig()
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-xs text-fg-2">
      <ShieldCheck size={16} aria-hidden className="mt-0.5 shrink-0 text-teal" />
      <p>
        Ce document est joint tel quel à chaque appel IA ({AI_USES}) pour que les propositions
        correspondent à ton poste : les tâches hors de ton périmètre ne te sont plus proposées. Il
        est conservé dans la base chiffrée locale.{' '}
        {config === null ? null : config.enabled ? (
          <strong className="font-semibold text-fg">
            Destinataire actuel : {providerHost(config.baseUrl)} ({config.model}).
          </strong>
        ) : (
          <strong className="font-semibold text-fg">
            IA désactivée : rien n’est transmis pour l’instant.
          </strong>
        )}
      </p>
    </div>
  )
}

function WorkContextEditor({ context }: { context: WorkContext }) {
  const save = useWorkspaceMutation('workContextSave')
  const [editing, setEditing] = useDraftField(DRAFT_KEY, 'editing', false)
  const [content, setContent] = useDraftField(DRAFT_KEY, 'content', context.contentMarkdown)
  const [failed, setFailed] = useState(false)

  const tooLong = content.length > WORK_CONTEXT_MAX_CHARS
  const isDirty = content !== context.contentMarkdown

  const startEditing = (initial?: string) => {
    if (initial !== undefined) setContent(initial)
    setFailed(false)
    setEditing(true)
  }

  const cancel = () => {
    setContent(context.contentMarkdown)
    setEditing(false)
    clearDraft(DRAFT_KEY)
  }

  const submit = async () => {
    setFailed(false)
    try {
      await save.mutateAsync({ contentMarkdown: content })
      clearDraft(DRAFT_KEY)
      setEditing(false)
    } catch {
      setFailed(true)
    }
  }

  if (!editing) {
    if (!context.contentMarkdown.trim()) {
      return (
        <Card title="Aucun contexte renseigné">
          <p className="text-sm text-fg-2">
            Décris ton rôle, ton périmètre, ce qui n’en fait pas partie, tes outils et les
            informations utiles à toute ton activité. L’IA s’en sert pour ne te proposer que les
            actions qui relèvent de ton poste.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => startEditing(WORK_CONTEXT_TEMPLATE)}>
              <FilePlus2 size={14} aria-hidden />
              Partir d’un modèle
            </Button>
            <Button variant="secondary" onClick={() => startEditing('')}>
              <Pencil size={14} aria-hidden />
              Page vierge
            </Button>
          </div>
        </Card>
      )
    }
    return (
      <Card
        title="Contexte transmis à l’IA"
        subtitle={
          context.updatedAt
            ? `Mis à jour le ${new Date(context.updatedAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}`
            : undefined
        }
        actions={
          <Button variant="secondary" onClick={() => startEditing()}>
            <Pencil size={14} aria-hidden />
            Modifier
          </Button>
        }
      >
        <MarkdownView content={context.contentMarkdown} variant="document" />
      </Card>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          disabled={save.isPending || tooLong || !isDirty}
          onClick={() => void submit()}
        >
          {save.isPending ? 'Enregistrement…' : 'Enregistrer'}
        </Button>
        <Button variant="ghost" disabled={save.isPending} onClick={cancel}>
          <X size={14} aria-hidden />
          Annuler
        </Button>
        <span
          className={cx(
            'ml-auto text-xs tk-tabular',
            tooLong ? 'font-semibold text-[color:var(--tk-status-critical)]' : 'text-muted',
          )}
          aria-live="polite"
        >
          {content.length.toLocaleString('fr-FR')} /{' '}
          {WORK_CONTEXT_MAX_CHARS.toLocaleString('fr-FR')} caractères
        </span>
      </div>
      {tooLong ? (
        <p role="alert" className="text-xs text-[color:var(--tk-status-critical)]">
          Le contexte est joint à chaque appel IA : raccourcis-le à{' '}
          {WORK_CONTEXT_MAX_CHARS.toLocaleString('fr-FR')} caractères au plus.
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="text-xs text-[color:var(--tk-status-critical)]">
          L’enregistrement a échoué. Réessaie.
        </p>
      ) : null}
      <RichMarkdownEditor
        value={content}
        onChange={setContent}
        placeholder="Mon rôle, mon périmètre, ce qui n’en fait pas partie, mes outils…"
      />
    </div>
  )
}

/** Contexte de travail de l'utilisateur, joint aux appels IA (ADR-034). */
export default function WorkContextPage() {
  const query = useWorkspaceQuery('workContextGet', {})
  return (
    <>
      <PageHeader
        title="Mon contexte"
        subtitle="Ton rôle, ton périmètre et ton environnement de travail, pour des propositions IA adaptées à ton poste."
      />
      <div className="grid max-w-4xl gap-4">
        <TransmissionNotice />
        {query.data ? (
          // Remonté à chaque enregistrement : le brouillon repart de la version enregistrée.
          <WorkContextEditor key={query.data.updatedAt ?? 'empty'} context={query.data} />
        ) : query.isError ? (
          <p role="alert" className="text-sm text-[color:var(--tk-status-critical)]">
            Impossible de lire le contexte de travail (base locale indisponible).
          </p>
        ) : (
          <p className="text-sm text-muted">Chargement…</p>
        )}
      </div>
    </>
  )
}
