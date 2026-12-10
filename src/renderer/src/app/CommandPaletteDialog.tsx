import {
  FileText,
  FolderKanban,
  IdCard,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  Plus,
  Search,
  Settings,
  Tags,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'wouter'
import type { SearchResultItem, SearchResultKind } from '@shared/workspace/model'
import { Dialog } from '../components/ui/Dialog'
import { callWorkspace, queryClient } from '../lib/workspace'

const QUICK_ROUTES = [
  { path: '/', label: 'Cockpit du jour', icon: LayoutDashboard },
  { path: '/inbox', label: 'Boîte d’ingestion', icon: Inbox },
  { path: '/planning', label: 'Planification (Kanban & liste)', icon: KanbanSquare },
  { path: '/projects', label: 'Projets', icon: FolderKanban },
  { path: '/transverse', label: 'Transverse', icon: Tags },
  { path: '/notes', label: 'Notes & réunions', icon: FileText },
  { path: '/context', label: 'Mon contexte de travail', icon: IdCard },
  { path: '/settings', label: 'Paramètres', icon: Settings },
] as const

const KIND_LABELS: Record<SearchResultKind, string> = {
  project: 'Projet',
  event: 'Fait projet',
  note: 'Note',
  task: 'Tâche',
  source: 'Source',
  doc: 'Documentation',
}

function targetHref(item: SearchResultItem): string {
  switch (item.kind) {
    case 'project':
      return `/projects/${item.id}`
    case 'event':
      return item.projectId ? `/projects/${item.projectId}` : '/projects'
    case 'note':
      return `/notes?id=${item.id}`
    case 'task':
      return `/planning?taskId=${item.id}`
    case 'source':
      return `/inbox?id=${item.id}`
    case 'doc':
      return item.projectId ? `/projects/${item.projectId}?tab=docs&docId=${item.id}` : '/projects'
  }
}

export default function CommandPaletteDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Recherche globale & navigation"
      subtitle="Recherche plein texte SQLite FTS5 ou accès rapide aux vues (Ctrl+K)."
    >
      {open ? <CommandPaletteBody onClose={onClose} /> : null}
    </Dialog>
  )
}

function CommandPaletteBody({ onClose }: { onClose: () => void }) {
  const [, navigate] = useLocation()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResultItem[]>([])
  const [searching, setSearching] = useState(false)
  const [creatingTask, setCreatingTask] = useState(false)

  useEffect(() => {
    const trimmed = query.trim()
    if (!trimmed) {
      return
    }
    let active = true
    const timer = setTimeout(() => {
      setSearching(true)
      void callWorkspace('workspaceSearch', { query: trimmed, limit: 20 })
        .then((items) => {
          if (active) setResults(items)
        })
        .catch(() => {
          if (active) setResults([])
        })
        .finally(() => {
          if (active) setSearching(false)
        })
    }, 100)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query])

  const trimmed = query.trim()
  const visibleResults = trimmed ? results : []
  const matchingRoutes = trimmed
    ? QUICK_ROUTES.filter((r) => r.label.toLowerCase().includes(trimmed.toLowerCase()))
    : QUICK_ROUTES

  const goTo = (href: string) => {
    navigate(href)
    onClose()
  }

  const quickCreateTask = async () => {
    if (!trimmed || creatingTask) return
    setCreatingTask(true)
    try {
      const created = await callWorkspace('taskCreate', {
        projectId: null,
        title: trimmed.slice(0, 200),
      })
      await queryClient.invalidateQueries({ queryKey: ['workspace'] })
      goTo(`/planning?taskId=${created.id}`)
    } finally {
      setCreatingTask(false)
    }
  }

  return (
    <div className="grid gap-3">
      <div className="relative">
        <Search
          size={15}
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
        />
        <input
          autoFocus
          type="search"
          aria-label="Rechercher dans Task"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (visibleResults[0]) {
                e.preventDefault()
                goTo(targetHref(visibleResults[0]))
              } else if (matchingRoutes[0]) {
                e.preventDefault()
                goTo(matchingRoutes[0].path)
              }
            }
          }}
          placeholder="Projet, note, tâche, e-mail, mot-clé…"
          className="h-10 w-full rounded-md border border-border-strong bg-surface-2 pr-3 pl-9 text-sm text-fg"
        />
      </div>

      {trimmed ? (
        <div className="grid gap-2">
          <button
            type="button"
            disabled={creatingTask}
            onClick={() => void quickCreateTask()}
            className="flex items-center justify-between gap-2 rounded-lg border border-pink/40 bg-surface-2 px-3 py-2 text-left text-xs font-medium text-fg hover:border-pink disabled:opacity-60"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Plus size={14} aria-hidden className="shrink-0 text-pink" />
              <span className="truncate">Créer la tâche « {trimmed} »</span>
            </span>
            <span className="shrink-0 text-[10px] text-muted">Transverse</span>
          </button>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            {searching ? 'Recherche en cours…' : `Résultats (${visibleResults.length})`}
          </p>
          {visibleResults.length === 0 && !searching ? (
            <p className="rounded-lg border border-border bg-surface-2 p-3 text-xs text-muted">
              Aucun résultat FTS5 correspondant.
            </p>
          ) : (
            <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-surface-2">
              {visibleResults.map((item) => (
                <li key={`${item.kind}:${item.id}`}>
                  <button
                    type="button"
                    onClick={() => goTo(targetHref(item))}
                    className="flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left hover:bg-surface"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-fg">{item.title}</p>
                      {item.snippet ? (
                        <p className="mt-0.5 line-clamp-1 text-xs text-muted">{item.snippet}</p>
                      ) : null}
                    </div>
                    <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold uppercase text-pink">
                      {KIND_LABELS[item.kind]}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {matchingRoutes.length > 0 ? (
        <div className="grid gap-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Navigation rapide
          </p>
          <ul className="grid gap-1 sm:grid-cols-2">
            {matchingRoutes.map((route) => {
              const Icon = route.icon
              return (
                <li key={route.path}>
                  <button
                    type="button"
                    onClick={() => goTo(route.path)}
                    className="flex w-full items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-left text-xs font-medium text-fg hover:border-pink"
                  >
                    <Icon size={14} aria-hidden className="text-teal" />
                    <span className="truncate">{route.label}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
