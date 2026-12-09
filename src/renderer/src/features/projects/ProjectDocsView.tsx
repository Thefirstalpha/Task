import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  FilePlus2,
  FolderPlus,
  History,
  Loader2,
  Pencil,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { AiDocPageOperation, AiDocProposal } from '@shared/ai/model'
import type { ProjectDocPageSummary } from '@shared/workspace/model'
import { MarkdownView } from '../../components/MarkdownView'
import { RichMarkdownEditor } from '../../components/RichMarkdownEditor'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { DocHistoryDialog } from './DocHistoryDialog'
import { useAiConfig } from '../../lib/ai'
import { cx } from '../../lib/cx'
import { useT } from '../../i18n'
import { queryClient, useWorkspaceMutation, useWorkspaceQuery } from '../../lib/workspace'

interface TreeNode {
  page: ProjectDocPageSummary
  children: TreeNode[]
}

function buildDocTree(pages: ProjectDocPageSummary[]): TreeNode[] {
  const byId = new Map(pages.map((p) => [p.id, p]))
  const childrenMap = new Map<string | null, ProjectDocPageSummary[]>()
  for (const page of pages) {
    const parentKey = page.parentId && byId.has(page.parentId) ? page.parentId : null
    const list = childrenMap.get(parentKey) ?? []
    list.push(page)
    childrenMap.set(parentKey, list)
  }

  const visited = new Set<string>()
  const build = (parentId: string | null): TreeNode[] => {
    const items = childrenMap.get(parentId) ?? []
    return items
      .filter((item) => !visited.has(item.id))
      .map((item) => {
        visited.add(item.id)
        return {
          page: item,
          children: build(item.id),
        }
      })
  }

  return build(null)
}

function collectDescendantIds(pages: ProjectDocPageSummary[], rootId: string): Set<string> {
  const blocked = new Set<string>([rootId])
  let added = true
  while (added) {
    added = false
    for (const page of pages) {
      if (page.parentId && blocked.has(page.parentId) && !blocked.has(page.id)) {
        blocked.add(page.id)
        added = true
      }
    }
  }
  return blocked
}

export function ProjectDocsView({
  projectId,
  projectUpdatedAt,
  initialDocId,
}: {
  projectId: string
  projectUpdatedAt: string
  initialDocId?: string | null
}) {
  const docsQuery = useWorkspaceQuery('projectDocsList', { projectId })
  const proposalQuery = useWorkspaceQuery('projectDocProposalGet', { projectId })
  const aiConfig = useAiConfig()
  const t = useT()

  const createDoc = useWorkspaceMutation('projectDocCreate')
  const updateDoc = useWorkspaceMutation('projectDocUpdate')
  const deleteDoc = useWorkspaceMutation('projectDocDelete')
  const deleteProposal = useWorkspaceMutation('projectDocProposalDelete')
  const applyProposal = useWorkspaceMutation('projectDocProposalApply')
  const createTask = useWorkspaceMutation('taskCreate')

  const [selectedDocId, setSelectedDocId] = useState<string | null>(initialDocId ?? null)
  const [generating, setGenerating] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  // Page tout juste créée : elle s'ouvre directement dans l'éditeur.
  const [editOnOpenId, setEditOnOpenId] = useState<string | null>(null)

  const docs = useMemo(() => docsQuery.data ?? [], [docsQuery.data])
  const tree = useMemo(() => buildDocTree(docs), [docs])
  const proposal = proposalQuery.data ?? null

  const activeDoc = useMemo(() => {
    if (docs.length === 0) return null
    if (selectedDocId) {
      const found = docs.find((d) => d.id === selectedDocId)
      if (found) return found
    }
    if (initialDocId) {
      const fromParam = docs.find((d) => d.id === initialDocId)
      if (fromParam) return fromParam
    }
    return docs[0] ?? null
  }, [docs, selectedDocId, initialDocId])

  const isStale = useMemo(() => {
    const first = docs[0]
    if (!first) return false
    const latestDocUpdate = docs.reduce(
      (max, d) => (d.updatedAt > max ? d.updatedAt : max),
      first.updatedAt,
    )
    return projectUpdatedAt > latestDocUpdate
  }, [docs, projectUpdatedAt])

  const aiEnabled = Boolean(aiConfig?.enabled)

  async function handleCreatePage(parentId: string | null) {
    setFeedback(null)
    const res = await createDoc.mutateAsync({
      projectId,
      parentId,
      title: parentId ? 'Nouvelle sous-page' : 'Nouvelle page',
      bodyMarkdown: '',
    })
    setEditOnOpenId(res.id)
    setSelectedDocId(res.id)
  }

  async function handleMovePage(page: ProjectDocPageSummary, direction: -1 | 1) {
    const siblings = docs.filter((d) => d.parentId === page.parentId)
    const index = siblings.findIndex((s) => s.id === page.id)
    const targetIndex = index + direction
    if (index < 0 || targetIndex < 0 || targetIndex >= siblings.length) return
    const sibling = siblings[targetIndex]
    if (!sibling) return
    await updateDoc.mutateAsync({ id: page.id, position: sibling.position })
    await updateDoc.mutateAsync({ id: sibling.id, position: page.position })
  }

  async function handleDeletePage(page: ProjectDocPageSummary) {
    await deleteDoc.mutateAsync({ id: page.id })
    if (activeDoc?.id === page.id) {
      const remaining = docs.filter((d) => d.id !== page.id)
      setSelectedDocId(remaining[0]?.id ?? null)
    }
  }

  async function handleGenerateProposal() {
    setGenerating(true)
    setAiError(null)
    setFeedback(null)
    try {
      const outcome = await window.task.ai.proposeProjectDocs({ projectId })
      if (!outcome.ok) {
        const base =
          outcome.reason === 'invalid-output'
            ? 'L’IA n’a pas produit de proposition de documentation exploitable.'
            : t.ai.errors[outcome.reason]
        setAiError(outcome.detail ? `${base} (${outcome.detail})` : base)
      } else {
        await queryClient.invalidateQueries({ queryKey: ['workspace', 'projectDocProposalGet'] })
      }
    } finally {
      setGenerating(false)
    }
  }

  async function handleApplyProposal(operations: AiDocPageOperation[]) {
    if (operations.length === 0) return
    const result = await applyProposal.mutateAsync({ projectId, operations })
    const firstId = result.createdPageIds[0] ?? result.updatedPageIds[0]
    if (firstId) setSelectedDocId(firstId)
    setFeedback('Documentation mise à jour après validation.')
  }

  async function handleRejectProposal() {
    await deleteProposal.mutateAsync({ projectId })
  }

  async function handleConvertToTask(taskTitle: string) {
    await createTask.mutateAsync({
      projectId,
      title: taskTitle,
      priority: 'medium',
      columnStatus: 'todo',
    })
    setFeedback(`Tâche « ${taskTitle} » ajoutée au projet.`)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-1 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <BookOpen size={16} className="text-pink" aria-hidden />
          <span className="text-sm font-semibold text-fg">Base de connaissances du projet</span>
          {isStale ? (
            <Badge tone="accent">Projet mis à jour depuis la dernière édition</Badge>
          ) : null}
          {feedback ? <span className="text-xs text-emerald-400">{feedback}</span> : null}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            disabled={!aiEnabled || generating}
            onClick={() => void handleGenerateProposal()}
            title={
              aiEnabled
                ? 'Analyser les tâches, notes et événements pour proposer des mises à jour'
                : 'Activez d’abord l’IA dans les Paramètres'
            }
          >
            {generating ? (
              <Loader2 size={14} className="animate-spin" aria-hidden />
            ) : (
              <Sparkles size={14} aria-hidden />
            )}
            Mettre à jour la doc avec l’IA
          </Button>
        </div>
      </div>

      {aiError ? (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {aiError}
        </div>
      ) : null}

      {proposal ? (
        <AiProposalBanner
          key={proposal.generatedAt}
          proposal={proposal}
          docs={docs}
          applying={applyProposal.isPending}
          rejecting={deleteProposal.isPending}
          onApply={(ops) => void handleApplyProposal(ops)}
          onReject={() => void handleRejectProposal()}
        />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[270px_minmax(0,1fr)]">
        <Card
          accent
          title="Sommaire"
          actions={
            <Button
              variant="ghost"
              onClick={() => void handleCreatePage(null)}
              title="Créer une nouvelle page racine"
            >
              <FilePlus2 size={14} aria-hidden />
              Page
            </Button>
          }
        >
          {tree.length === 0 ? (
            <p className="text-xs text-muted">
              Aucune page pour l’instant. Crée une page manuellement ou demande à l’IA de structurer
              la documentation.
            </p>
          ) : (
            <ul className="space-y-1">
              {tree.map((node) => (
                <DocTreeBranch
                  key={node.page.id}
                  node={node}
                  depth={0}
                  activeId={activeDoc?.id ?? null}
                  onSelect={(id) => setSelectedDocId(id)}
                  onAddChild={(parentId) => void handleCreatePage(parentId)}
                  onMove={(page, dir) => void handleMovePage(page, dir)}
                  onDelete={(page) => void handleDeletePage(page)}
                />
              ))}
            </ul>
          )}
        </Card>

        <Card>
          {activeDoc ? (
            <DocPageEditor
              key={activeDoc.id}
              page={activeDoc}
              allPages={docs}
              initialEditing={activeDoc.id === editOnOpenId}
              saving={updateDoc.isPending}
              onSave={async (patch) => {
                await updateDoc.mutateAsync({ id: activeDoc.id, ...patch })
                setFeedback('Page enregistrée.')
              }}
              onConvertToTask={(title) => void handleConvertToTask(title)}
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <BookOpen size={28} className="text-muted" aria-hidden />
              <div className="space-y-1">
                <p className="text-sm font-medium text-fg">
                  Aucune page de documentation sélectionnée
                </p>
                <p className="text-xs text-muted">
                  Centralise ici l’architecture, les décisions, les liens et le suivi du projet.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" onClick={() => void handleCreatePage(null)}>
                  <FilePlus2 size={14} aria-hidden />
                  Créer une première page
                </Button>
                {aiEnabled ? (
                  <Button
                    variant="secondary"
                    disabled={generating}
                    onClick={() => void handleGenerateProposal()}
                  >
                    <Sparkles size={14} aria-hidden />
                    Proposer avec l’IA
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

function DocTreeBranch({
  node,
  depth,
  activeId,
  onSelect,
  onAddChild,
  onMove,
  onDelete,
}: {
  node: TreeNode
  depth: number
  activeId: string | null
  onSelect: (id: string) => void
  onAddChild: (parentId: string) => void
  onMove: (page: ProjectDocPageSummary, direction: -1 | 1) => void
  onDelete: (page: ProjectDocPageSummary) => void
}) {
  const isActive = node.page.id === activeId
  return (
    <li>
      <div
        className={cx(
          'group flex items-center justify-between gap-1 rounded-md px-2 py-1.5 text-sm transition-colors',
          isActive
            ? 'bg-pink/15 text-fg font-medium'
            : 'text-muted hover:bg-surface-2 hover:text-fg',
        )}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
      >
        <button
          type="button"
          onClick={() => onSelect(node.page.id)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <span className="truncate">{node.page.title}</span>
          {node.page.aiSuggested ? <Badge tone="accent">IA</Badge> : null}
        </button>
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            onClick={() => onAddChild(node.page.id)}
            title="Ajouter une sous-page"
            aria-label={`Ajouter une sous-page à ${node.page.title}`}
            className="rounded p-1 text-muted hover:bg-surface-3 hover:text-fg"
          >
            <FolderPlus size={12} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onMove(node.page, -1)}
            title="Monter"
            aria-label={`Monter ${node.page.title}`}
            className="rounded p-1 text-muted hover:bg-surface-3 hover:text-fg"
          >
            <ArrowUp size={12} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onMove(node.page, 1)}
            title="Descendre"
            aria-label={`Descendre ${node.page.title}`}
            className="rounded p-1 text-muted hover:bg-surface-3 hover:text-fg"
          >
            <ArrowDown size={12} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onDelete(node.page)}
            title="Supprimer la page"
            aria-label={`Supprimer ${node.page.title}`}
            className="rounded p-1 text-muted hover:bg-red-500/20 hover:text-red-300"
          >
            <Trash2 size={12} aria-hidden />
          </button>
        </div>
      </div>
      {node.children.length > 0 ? (
        <ul className="mt-0.5 space-y-0.5">
          {node.children.map((child) => (
            <DocTreeBranch
              key={child.page.id}
              node={child}
              depth={depth + 1}
              activeId={activeId}
              onSelect={onSelect}
              onAddChild={onAddChild}
              onMove={onMove}
              onDelete={onDelete}
            />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

/**
 * Page de documentation : affichée en lecture (rendu Markdown) par défaut, l'éditeur ne
 * s'ouvre qu'à la demande (bouton « Modifier ») ou pour une page tout juste créée.
 */
export function DocPageEditor({
  page,
  allPages,
  initialEditing = false,
  saving,
  onSave,
  onConvertToTask,
}: {
  page: ProjectDocPageSummary
  allPages: ProjectDocPageSummary[]
  initialEditing?: boolean
  saving: boolean
  onSave: (patch: { title: string; parentId: string | null; bodyMarkdown: string }) => Promise<void>
  onConvertToTask: (title: string) => void
}) {
  const [editing, setEditing] = useState(initialEditing)
  const [title, setTitle] = useState(page.title)
  const [parentId, setParentId] = useState<string | null>(page.parentId)
  const [bodyMarkdown, setBodyMarkdown] = useState(page.bodyMarkdown)
  // Version de la page sur laquelle porte l'édition locale : permet de détecter une
  // modification venue d'ailleurs (assistant IA, proposition appliquée…) pendant l'édition.
  const [basePage, setBasePage] = useState(page)
  const [externalChange, setExternalChange] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)

  const matches = (ref: ProjectDocPageSummary) =>
    title === ref.title && parentId === ref.parentId && bodyMarkdown === ref.bodyMarkdown

  if (page.updatedAt !== basePage.updatedAt) {
    setBasePage(page)
    if (matches(page)) {
      // Notre propre enregistrement (ou changement identique) : rien à resynchroniser.
      setExternalChange(false)
    } else if (matches(basePage)) {
      // Aucune édition locale en cours : on affiche simplement la nouvelle version.
      setTitle(page.title)
      setParentId(page.parentId)
      setBodyMarkdown(page.bodyMarkdown)
      setExternalChange(false)
    } else {
      // Éditions locales non enregistrées : on ne les écrase pas, on prévient.
      setExternalChange(true)
    }
  }

  const reloadFromPage = () => {
    setTitle(page.title)
    setParentId(page.parentId)
    setBodyMarkdown(page.bodyMarkdown)
    setExternalChange(false)
  }

  const blockedIds = useMemo(() => collectDescendantIds(allPages, page.id), [allPages, page.id])
  const parentOptions = useMemo(
    () => allPages.filter((candidate) => !blockedIds.has(candidate.id)),
    [allPages, blockedIds],
  )

  const isDirty =
    title !== page.title || parentId !== page.parentId || bodyMarkdown !== page.bodyMarkdown

  const finishEditing = async () => {
    if (isDirty) {
      if (!title.trim()) return
      await onSave({ title: title.trim(), parentId, bodyMarkdown })
    }
    setEditing(false)
  }

  const cancelEditing = () => {
    reloadFromPage()
    setEditing(false)
  }

  const historyDialog = (
    <DocHistoryDialog page={page} open={historyOpen} onClose={() => setHistoryOpen(false)} />
  )

  if (!editing) {
    const parentTitle = page.parentId
      ? allPages.find((candidate) => candidate.id === page.parentId)?.title
      : undefined
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            {parentTitle ? <p className="text-xs text-muted">{parentTitle}</p> : null}
            <h2 className="text-lg font-semibold text-fg">{page.title}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil size={14} aria-hidden />
              Modifier
            </Button>
            <Button variant="ghost" onClick={() => setHistoryOpen(true)}>
              <History size={14} aria-hidden />
              Historique
            </Button>
          </div>
        </div>
        {historyDialog}
        {page.bodyMarkdown.trim() ? (
          <MarkdownView content={page.bodyMarkdown} variant="document" />
        ) : (
          <p className="text-sm text-muted">
            Cette page est vide. Clique sur « Modifier » pour la rédiger.
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {externalChange ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-orange/40 bg-orange/10 px-3 py-2 text-xs text-fg"
        >
          <TriangleAlert size={16} aria-hidden className="shrink-0 text-orange" />
          <span className="flex-1">
            Cette page a été modifiée ailleurs (par exemple par l'assistant IA) pendant que tu
            l'éditais. Enregistrer maintenant écraserait cette nouvelle version.
          </span>
          <Button variant="secondary" onClick={reloadFromPage}>
            Charger la version à jour
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[220px] flex-1 space-y-1">
          <span className="text-xs font-medium text-muted">Titre de la page</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-md border border-border bg-surface-1 px-3 py-1.5 text-sm font-medium text-fg focus:border-pink focus:outline-none"
          />
        </label>
        <label className="w-56 space-y-1">
          <span className="text-xs font-medium text-muted">Page parente</span>
          <select
            value={parentId ?? ''}
            onChange={(e) => setParentId(e.target.value || null)}
            className="w-full rounded-md border border-border bg-surface-1 px-2.5 py-1.5 text-sm text-fg focus:border-pink focus:outline-none"
          >
            <option value="">(Racine du sommaire)</option>
            {parentOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.title}
              </option>
            ))}
          </select>
        </label>
        <Button
          variant="primary"
          disabled={saving || !title.trim() || !isDirty}
          onClick={() => void onSave({ title: title.trim(), parentId, bodyMarkdown })}
        >
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </Button>
        <Button
          variant="secondary"
          disabled={saving || (isDirty && !title.trim())}
          onClick={() => void finishEditing()}
          title={
            isDirty ? 'Enregistrer puis revenir à la lecture' : 'Revenir à la lecture de la page'
          }
        >
          <BookOpen size={14} aria-hidden />
          Terminer
        </Button>
        {isDirty ? (
          <Button variant="ghost" disabled={saving} onClick={cancelEditing}>
            <X size={14} aria-hidden />
            Annuler
          </Button>
        ) : null}
        <Button variant="ghost" onClick={() => setHistoryOpen(true)}>
          <History size={14} aria-hidden />
          Historique
        </Button>
      </div>
      {historyDialog}

      <RichMarkdownEditor
        value={bodyMarkdown}
        onChange={setBodyMarkdown}
        onConvertToTask={onConvertToTask}
        placeholder="Rédige ou colle ici la documentation structurée de cette page…"
      />
    </div>
  )
}

function AiProposalBanner({
  proposal,
  docs,
  applying,
  rejecting,
  onApply,
  onReject,
}: {
  proposal: AiDocProposal
  docs: ProjectDocPageSummary[]
  applying: boolean
  rejecting: boolean
  onApply: (operations: AiDocPageOperation[]) => void
  onReject: () => void
}) {
  const [selected, setSelected] = useState<boolean[]>(() => proposal.operations.map(() => true))
  const docById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs])

  const selectedOps = proposal.operations.filter((_, index) => selected[index])

  return (
    <Card
      accent
      title="Proposition de mise à jour documentaire (validation requise)"
      subtitle={`${proposal.model} · ${proposal.summary}`}
      actions={
        <div className="flex items-center gap-2">
          <Button variant="ghost" disabled={rejecting} onClick={onReject}>
            <X size={14} aria-hidden />
            Rejeter
          </Button>
          {proposal.operations.length > 0 ? (
            <Button
              variant="primary"
              disabled={applying || selectedOps.length === 0}
              onClick={() => onApply(selectedOps)}
            >
              <Check size={14} aria-hidden />
              Appliquer la sélection ({selectedOps.length})
            </Button>
          ) : null}
        </div>
      }
    >
      {proposal.operations.length === 0 ? (
        <p className="text-xs text-muted">
          L’IA estime que la documentation actuelle est déjà à jour par rapport aux éléments
          récents.
        </p>
      ) : (
        <ul className="space-y-3">
          {proposal.operations.map((op, index) => {
            const targetTitle =
              op.kind === 'update_page' ? (docById.get(op.pageId)?.title ?? op.title) : op.title
            return (
              <li
                key={`${op.kind}-${op.kind === 'update_page' ? op.pageId : op.title}-${index}`}
                className="rounded-lg border border-border bg-surface-1 p-3"
              >
                <label className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={Boolean(selected[index])}
                    onChange={(e) => {
                      const next = [...selected]
                      next[index] = e.target.checked
                      setSelected(next)
                    }}
                    className="mt-1 accent-pink"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={op.kind === 'create_page' ? 'accent' : 'neutral'}>
                        {op.kind === 'create_page' ? 'Nouvelle page' : 'Mise à jour'}
                      </Badge>
                      <span className="text-sm font-semibold text-fg">{op.title}</span>
                      {op.kind === 'update_page' && targetTitle !== op.title ? (
                        <span className="text-xs text-muted">(remplace « {targetTitle} »)</span>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted">{op.reason}</p>
                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded border border-border bg-surface-2 p-2 text-xs text-fg">
                      {op.bodyMarkdown}
                    </pre>
                  </div>
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
