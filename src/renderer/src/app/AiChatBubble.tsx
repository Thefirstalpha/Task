import {
  Bot,
  Check,
  Loader2,
  PanelRight,
  PictureInPicture2,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Link, useLocation, useSearch } from 'wouter'
import type {
  AiChatMessage,
  AiChatOperation,
  AiChatPageContext,
  AiChatPlan,
} from '@shared/ai/model'
import { MarkdownView } from '../components/MarkdownView'
import { TextDiffView } from '../components/TextDiffView'
import { computeTextDiff } from '@shared/text-diff'
import { UUID_PATTERN } from '@shared/uuid'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { useT } from '../i18n'
import { useAiConfig } from '../lib/ai'
import { getApi } from '../lib/api'
import { useWorkspaceMutation, useWorkspaceQuery } from '../lib/workspace'

const MIN_PANEL_WIDTH = 320
const MAX_PANEL_WIDTH = 760
const DEFAULT_PANEL_WIDTH = 420
const WIDTH_STORAGE_KEY = 'task:ai-chat-width'
const DOCKED_STORAGE_KEY = 'task:ai-chat-docked'

function clampPanelWidth(width: number): number {
  return Math.max(MIN_PANEL_WIDTH, Math.min(MAX_PANEL_WIDTH, Math.round(width)))
}

function readInitialPanelWidth(): number {
  if (typeof window === 'undefined') return DEFAULT_PANEL_WIDTH
  try {
    const raw = window.localStorage.getItem(WIDTH_STORAGE_KEY)
    const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN
    return Number.isFinite(parsed) ? clampPanelWidth(parsed) : DEFAULT_PANEL_WIDTH
  } catch {
    return DEFAULT_PANEL_WIDTH
  }
}

function describeOperation(
  op: AiChatOperation,
  projectNames: ReadonlyMap<string, string>,
  taskNames: ReadonlyMap<string, string>,
): string {
  switch (op.kind) {
    case 'add_project_event':
      return `Consigner sur « ${projectNames.get(op.projectId) ?? 'Projet'} » : ${op.title}`
    case 'complete_task':
      return `Terminer la tâche : « ${taskNames.get(op.taskId) ?? op.taskId} »`
    case 'create_task':
      return `Créer la tâche${op.projectId ? ` (${projectNames.get(op.projectId) ?? 'Projet'})` : ' (transverse)'} : « ${op.title} »`
    case 'create_note':
      return `Créer la note${op.projectId ? ` (${projectNames.get(op.projectId) ?? 'Projet'})` : ''} : « ${op.title} »`
    case 'create_doc_page':
      return `Créer la page de doc (${projectNames.get(op.projectId) ?? 'Projet'}) : « ${op.title} »`
    case 'update_doc_page':
      return `Mettre à jour la doc : « ${op.title} »`
  }
}

/** Trace, dans le fil, des actions validées par l'utilisateur (non envoyée à l'IA). */
interface AppliedEntry {
  role: 'applied'
  operations: string[]
  skipped: number
  summary: string
}

type ThreadEntry = AiChatMessage | AppliedEntry

const isChatMessage = (entry: ThreadEntry): entry is AiChatMessage => entry.role !== 'applied'

type UpdateDocPageOperation = Extract<AiChatOperation, { kind: 'update_doc_page' }>

/** Aperçu « git diff » d'une mise à jour de page de doc proposée par l'IA, avant validation. */
function DocUpdatePreview({ op }: { op: UpdateDocPageOperation }) {
  const pageQuery = useWorkspaceQuery('projectDocGet', { id: op.pageId })
  const current = pageQuery.data
  const stats = useMemo(
    () => (current ? computeTextDiff(current.bodyMarkdown, op.bodyMarkdown, 0) : null),
    [current, op.bodyMarkdown],
  )

  if (pageQuery.isPending) {
    return <p className="text-[11px] text-muted">Chargement de la version actuelle…</p>
  }
  if (!current) {
    return (
      <p role="alert" className="text-[11px] text-danger">
        Page introuvable : impossible d’afficher les modifications.
      </p>
    )
  }

  const titleChanged = current.title !== op.title
  return (
    <details open className="group grid gap-1.5">
      <summary className="flex cursor-pointer items-center gap-2 text-[11px] text-muted select-none">
        <span className="group-open:hidden">Voir les modifications</span>
        <span className="hidden group-open:inline">Masquer les modifications</span>
        {stats ? (
          <span className="font-mono tabular-nums">
            +{stats.added} −{stats.removed}
            {titleChanged ? ' · titre modifié' : ''}
          </span>
        ) : null}
      </summary>
      <div className="mt-1.5 grid gap-1.5">
        {titleChanged ? (
          <p className="text-[11px] text-fg-2">
            Titre : <del className="text-muted">{current.title}</del> →{' '}
            <ins className="font-semibold text-fg no-underline">{op.title}</ins>
          </p>
        ) : null}
        <TextDiffView before={current.bodyMarkdown} after={op.bodyMarkdown} className="max-h-60" />
      </div>
    </details>
  )
}

export default function AiChatBubble() {
  const t = useT()
  const config = useAiConfig()
  const [location] = useLocation()
  const searchString = useSearch()
  const [open, setOpen] = useState(false)
  const [docked, setDocked] = useState(
    () => typeof window !== 'undefined' && window.localStorage.getItem(DOCKED_STORAGE_KEY) === '1',
  )
  const [panelWidth, setPanelWidth] = useState<number>(readInitialPanelWidth)
  const [resizing, setResizing] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [messages, setMessages] = useState<ThreadEntry[]>([])
  const [plan, setPlan] = useState<AiChatPlan | null>(null)
  const [checked, setChecked] = useState<boolean[]>([])
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const threadRef = useRef<HTMLDivElement | null>(null)

  const projectsQuery = useWorkspaceQuery(
    'projectsList',
    { includeArchived: false },
    { enabled: open },
  )
  const tasksQuery = useWorkspaceQuery('tasksList', { includeDone: false }, { enabled: open })
  const applyPlan = useWorkspaceMutation('aiChatApply')

  const projectNames = useMemo(
    () => new Map((projectsQuery.data ?? []).map((p) => [p.id, p.name])),
    [projectsQuery.data],
  )
  const taskNames = useMemo(
    () => new Map((tasksQuery.data ?? []).map((task) => [task.id, task.title])),
    [tasksQuery.data],
  )

  const pageContext = useMemo<AiChatPageContext>(() => {
    const params = new URLSearchParams(searchString)
    const projectMatch = /^\/projects\/([^/?]+)/.exec(location)
    const rawProjectId = projectMatch?.[1]
    const rawNoteId = location.startsWith('/notes') ? params.get('id') : null
    const rawSourceId = location.startsWith('/inbox') ? params.get('id') : null
    return {
      route: searchString ? `${location}?${searchString}` : location,
      projectId: rawProjectId && UUID_PATTERN.test(rawProjectId) ? rawProjectId : undefined,
      noteId: rawNoteId && UUID_PATTERN.test(rawNoteId) ? rawNoteId : undefined,
      sourceId: rawSourceId && UUID_PATTERN.test(rawSourceId) ? rawSourceId : undefined,
    }
  }, [location, searchString])

  const activeProjectName = pageContext.projectId
    ? (projectNames.get(pageContext.projectId) ?? null)
    : null

  useEffect(() => {
    if (!open || !threadRef.current) return
    threadRef.current.scrollTop = threadRef.current.scrollHeight
  }, [messages, busy, plan, open, docked])

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = panelWidth
    setResizing(true)

    let latestWidth = startWidth
    const onMove = (moveEvent: PointerEvent) => {
      const delta = startX - moveEvent.clientX
      latestWidth = clampPanelWidth(startWidth + delta)
      setPanelWidth(latestWidth)
    }
    const onUp = () => {
      setResizing(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      try {
        window.localStorage.setItem(WIDTH_STORAGE_KEY, String(latestWidth))
      } catch {
        // Ignore storage errors
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const sendMessage = async () => {
    const trimmed = prompt.trim()
    if (!trimmed || busy) return
    const previousHistory = messages.filter(isChatMessage).slice(-16)
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }])
    setPrompt('')
    setBusy(true)
    setError(null)
    setPlan(null)
    setChecked([])
    try {
      const outcome = await getApi().ai.planChatAction({
        message: trimmed,
        history: previousHistory,
        context: pageContext,
      })
      if (!outcome.ok) {
        const base =
          outcome.reason === 'invalid-output'
            ? 'La réponse de l’IA était vide ou illisible.'
            : t.ai.errors[outcome.reason]
        setError(outcome.detail ? `${base} (${outcome.detail})` : base)
        return
      }
      setMessages((prev) => [...prev, { role: 'assistant', content: outcome.plan.summary }])
      if (outcome.plan.operations.length > 0) {
        setPlan(outcome.plan)
        setChecked(outcome.plan.operations.map(() => true))
      }
    } catch {
      setError(t.ai.errors['provider-error'])
    } finally {
      setBusy(false)
    }
  }

  const submitPrompt = async (event: FormEvent) => {
    event.preventDefault()
    await sendMessage()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter') return
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      const target = event.currentTarget
      const start = target.selectionStart
      const end = target.selectionEnd
      const nextValue = `${prompt.slice(0, start)}\n${prompt.slice(end)}`
      setPrompt(nextValue)
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 1
          textareaRef.current.selectionEnd = start + 1
        }
      })
      return
    }
    if (!event.shiftKey) {
      event.preventDefault()
      void sendMessage()
    }
  }

  const resetConversation = () => {
    setMessages([])
    setPlan(null)
    setChecked([])
    setError(null)
  }

  const applySelected = async () => {
    if (!plan) return
    const selected = plan.operations.filter((_, index) => checked[index])
    if (selected.length === 0) return
    setError(null)
    let result: Awaited<ReturnType<typeof applyPlan.mutateAsync>>
    try {
      result = await applyPlan.mutateAsync({ operations: selected })
    } catch {
      setError('L’application des actions a échoué : rien n’a été modifié.')
      return
    }
    setPlan(null)
    const docChanges = result.createdDocPageIds.length + result.updatedDocPageIds.length
    const docSuffix = docChanges > 0 ? `, ${docChanges} page(s) de doc` : ''
    setMessages((prev) => [
      ...prev,
      {
        role: 'applied',
        operations: selected.map((op) => describeOperation(op, projectNames, taskNames)),
        skipped: plan.operations.length - selected.length,
        summary: `${result.eventIds.length} fait(s), ${result.completedTaskIds.length} tâche(s) terminée(s), ${result.createdTaskIds.length} créée(s), ${result.noteIds.length} note(s)${docSuffix}`,
      },
    ])
  }

  const toggleDocked = () => {
    setDocked((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(DOCKED_STORAGE_KEY, next ? '1' : '0')
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-label="Ouvrir la bulle IA"
        onClick={() => setOpen(true)}
        className="fixed right-5 bottom-9 z-40 inline-flex items-center gap-2 rounded-full bg-[image:var(--tk-gradient-action)] px-3.5 py-2 text-xs font-semibold text-[color:var(--tk-on-action)] shadow-lg transition-transform hover:scale-105"
      >
        <Sparkles size={14} aria-hidden />
        Assistant IA
      </button>
    )
  }

  const ContainerTag = docked ? 'aside' : 'section'

  return (
    <ContainerTag
      aria-label={docked ? 'Assistant IA latéral' : 'Assistant IA conversationnel'}
      style={docked ? { width: `${panelWidth}px` } : undefined}
      className={
        docked
          ? 'relative flex h-full max-w-[65vw] shrink-0 flex-col gap-3 border-l border-border bg-surface-1 p-4'
          : 'tk-card tk-card--accent fixed right-5 bottom-9 z-40 flex w-[400px] max-w-[calc(100vw-2rem)] flex-col gap-3 p-4 shadow-2xl'
      }
    >
      {docked ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionner le panneau IA"
          aria-valuenow={panelWidth}
          aria-valuemin={MIN_PANEL_WIDTH}
          aria-valuemax={MAX_PANEL_WIDTH}
          onPointerDown={startResize}
          className={
            resizing
              ? 'absolute inset-y-0 left-0 w-1.5 cursor-col-resize bg-pink/60'
              : 'absolute inset-y-0 left-0 w-1.5 cursor-col-resize transition-colors hover:bg-pink/40'
          }
        />
      ) : null}

      <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
        <div className="flex items-center gap-2">
          <Bot size={16} aria-hidden className="text-pink" />
          <h2 className="text-sm font-semibold text-fg">Assistant IA</h2>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 || plan ? (
            <Button
              variant="ghost"
              iconOnly
              aria-label="Nouvelle discussion"
              title="Nouvelle discussion"
              onClick={resetConversation}
            >
              <RotateCcw size={13} aria-hidden />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            iconOnly
            aria-label={docked ? 'Passer en bulle flottante' : 'Ancrer à droite'}
            title={docked ? 'Passer en bulle flottante' : 'Ancrer à droite (style VS Code)'}
            onClick={toggleDocked}
          >
            {docked ? (
              <PictureInPicture2 size={14} aria-hidden />
            ) : (
              <PanelRight size={14} aria-hidden />
            )}
          </Button>
          <Button
            variant="ghost"
            iconOnly
            aria-label="Fermer la bulle IA"
            onClick={() => setOpen(false)}
          >
            <X size={14} aria-hidden />
          </Button>
        </div>
      </div>

      {!config?.ready ? (
        <p className="text-xs text-fg-2">
          Configure et active un fournisseur IA dans les{' '}
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="font-semibold text-teal underline"
          >
            Paramètres
          </Link>{' '}
          pour utiliser l’assistant.
        </p>
      ) : (
        <>
          {activeProjectName ? (
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <Badge tone="accent">Projet actif : {activeProjectName}</Badge>
            </div>
          ) : null}

          <div
            ref={threadRef}
            aria-label="Fil de discussion IA"
            className={
              docked
                ? 'min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1'
                : 'max-h-64 space-y-2.5 overflow-y-auto pr-1'
            }
          >
            {messages.length === 0 && !busy ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-muted">
                Pose une question sur le projet actif, brainstorme ou demande une action (tâche,
                note, événement).
              </p>
            ) : null}

            {messages.map((msg, index) =>
              msg.role === 'applied' ? (
                <div
                  key={`applied-${index}`}
                  role="status"
                  className="mr-4 grid gap-1.5 rounded-lg border border-teal/40 bg-surface-2 px-3 py-2.5 text-xs"
                >
                  <p className="flex items-center gap-1.5 font-semibold text-teal">
                    <Check size={13} aria-hidden />
                    Actions appliquées
                  </p>
                  <ul className="grid gap-1 text-fg-2">
                    {msg.operations.map((label, opIndex) => (
                      <li key={opIndex} className="flex items-start gap-1.5">
                        <span aria-hidden className="text-teal">
                          ✓
                        </span>
                        <span>{label}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-muted">
                    {msg.summary}
                    {msg.skipped > 0 ? ` · ${msg.skipped} action(s) non retenue(s)` : ''}
                  </p>
                </div>
              ) : (
                <div
                  key={`${msg.role}-${index}`}
                  className={
                    msg.role === 'user'
                      ? 'ml-6 rounded-lg bg-pink/15 px-3 py-2 text-xs whitespace-pre-wrap text-fg'
                      : 'mr-4 rounded-lg border border-border bg-surface-2 px-3 py-2.5'
                  }
                >
                  {msg.role === 'user' ? msg.content : <MarkdownView content={msg.content} />}
                </div>
              ),
            )}

            {busy ? (
              <div
                role="status"
                aria-label="L’assistant réfléchit"
                className="mr-4 flex items-center gap-2 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-xs text-muted"
              >
                <Loader2 size={13} className="animate-spin text-pink" aria-hidden />
                <span>L’assistant réfléchit…</span>
              </div>
            ) : null}

            {plan ? (
              <div className="grid gap-2.5 rounded-lg border border-border-strong bg-surface-2 p-3">
                <p className="text-xs font-semibold text-fg">Actions proposées</p>
                <ul className="grid gap-1.5">
                  {plan.operations.map((op, index) => (
                    <li key={index} className="flex items-start gap-2 text-xs text-fg-2">
                      <input
                        aria-label={describeOperation(op, projectNames, taskNames)}
                        type="checkbox"
                        checked={checked[index] ?? true}
                        onChange={(e) =>
                          setChecked((prev) =>
                            prev.map((v, i) => (i === index ? e.target.checked : v)),
                          )
                        }
                        className="mt-0.5 accent-pink"
                      />
                      <div className="grid min-w-0 flex-1 gap-1">
                        <span>{describeOperation(op, projectNames, taskNames)}</span>
                        {op.kind === 'update_doc_page' ? <DocUpdatePreview op={op} /> : null}
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-end gap-2 pt-1">
                  <Button variant="ghost" onClick={() => setPlan(null)}>
                    Annuler
                  </Button>
                  <Button
                    variant="primary"
                    disabled={!checked.some(Boolean) || applyPlan.isPending}
                    onClick={() => void applySelected()}
                  >
                    <Check size={13} aria-hidden />
                    Appliquer
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}

          <form onSubmit={(e) => void submitPrompt(e)} className="grid gap-2 pt-1">
            <textarea
              ref={textareaRef}
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Discute avec l’assistant ou demande une action… (Entrée pour envoyer, Ctrl+Entrée pour nouvelle ligne)"
              className="rounded-md border border-border-strong bg-surface-2 p-2.5 text-xs text-fg"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted">Entrée : envoyer · Ctrl+Entrée : ligne</span>
              <Button type="submit" variant="primary" disabled={!prompt.trim() || busy}>
                <Send size={13} aria-hidden />
                {busy ? 'Envoi…' : 'Envoyer'}
              </Button>
            </div>
          </form>
        </>
      )}
    </ContainerTag>
  )
}
