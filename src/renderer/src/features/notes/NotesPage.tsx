import { Calendar, CheckCircle2, Loader2, Pin, Plus, Search, Sparkles, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearch } from 'wouter'
import { todayIsoDate } from '@shared/dates'
import type { NoteSummary, TransverseTopicSummary } from '@shared/workspace/model'
import { RichMarkdownEditor } from '../../components/RichMarkdownEditor'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { TextDiffView } from '../../components/TextDiffView'
import { TopicPicker } from '../../components/ui/TopicPicker'
import { useT } from '../../i18n'
import { useAiConfig } from '../../lib/ai'
import { getApi } from '../../lib/api'
import { cx } from '../../lib/cx'
import { useWorkspaceMutation, useWorkspaceQuery } from '../../lib/workspace'

export default function NotesPage() {
  const t = useT()
  const searchString = useSearch()
  const requestedId = new URLSearchParams(searchString).get('id')

  const [scopeFilter, setScopeFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(requestedId)

  const projectsQuery = useWorkspaceQuery('projectsList', { includeArchived: false })
  const topicsQuery = useWorkspaceQuery('topicsList', { includeArchived: false })
  const notesQuery = useWorkspaceQuery('notesList', { includeArchived: false })

  const createNote = useWorkspaceMutation('noteCreate')
  const updateNote = useWorkspaceMutation('noteUpdate')
  const deleteNote = useWorkspaceMutation('noteDelete')
  const createTask = useWorkspaceMutation('taskCreate')

  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data])
  const topics = useMemo(() => topicsQuery.data ?? [], [topicsQuery.data])
  const notes = useMemo(() => notesQuery.data ?? [], [notesQuery.data])
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])

  const filteredNotes = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return notes.filter((note) => {
      if (scopeFilter === 'standalone' && note.projectId !== null) return false
      if (scopeFilter !== 'all' && scopeFilter !== 'standalone' && note.projectId !== scopeFilter) {
        return false
      }
      if (!needle) return true
      return (
        note.title.toLowerCase().includes(needle) ||
        note.bodyMarkdown.toLowerCase().includes(needle)
      )
    })
  }, [notes, scopeFilter, search])

  const selectedNote =
    notes.find((n) => n.id === selectedId) ?? filteredNotes[0] ?? notes[0] ?? null

  const handleNewNote = async () => {
    const projectId = scopeFilter !== 'all' && scopeFilter !== 'standalone' ? scopeFilter : null
    const created = await createNote.mutateAsync({
      projectId,
      title: 'Note de réunion',
      bodyMarkdown: '## Points abordés\n\n- \n\n## Actions\n\n- [ ] ',
      meetingDate: todayIsoDate(),
      participants: [],
    })
    setSelectedId(created.id)
  }

  return (
    <>
      <PageHeader
        title={t.notes.title}
        subtitle={t.notes.subtitle}
        actions={
          <Button variant="primary" onClick={() => void handleNewNote()}>
            <Plus size={16} aria-hidden />
            {t.notes.newNote}
          </Button>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
        {/* Colonne liste des notes */}
        <div className="flex flex-col gap-3">
          <select
            aria-label="Filtrer par projet"
            value={scopeFilter}
            onChange={(event) => setScopeFilter(event.target.value)}
            className="h-9 rounded-md border border-border-strong bg-surface px-2.5 text-xs text-fg"
          >
            <option value="all">Toutes les notes</option>
            <option value="standalone">Transverses (sans projet)</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search
              size={14}
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher une note…"
              className="h-8 w-full rounded-md border border-border-strong bg-surface pr-3 pl-8 text-xs text-fg"
            />
          </div>

          <div className="tk-card overflow-hidden">
            {filteredNotes.length === 0 ? (
              <p className="p-4 text-xs text-muted">{t.notes.emptyList}</p>
            ) : (
              <ul className="divide-y divide-border">
                {filteredNotes.map((note) => {
                  const active = selectedNote?.id === note.id
                  const project = note.projectId ? projectMap.get(note.projectId) : null
                  return (
                    <li key={note.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(note.id)}
                        className={cx(
                          'relative block w-full px-3.5 py-2.5 text-left transition-colors',
                          active ? 'bg-surface-2' : 'hover:bg-surface-2/60',
                        )}
                      >
                        {active ? (
                          <span
                            aria-hidden
                            className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-[image:var(--tk-gradient-sunset)]"
                          />
                        ) : null}
                        <div className="flex items-center gap-1.5">
                          {note.pinned ? (
                            <Pin size={12} aria-hidden className="shrink-0 text-gold" />
                          ) : null}
                          <p className="truncate text-sm font-medium text-fg">{note.title}</p>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted">
                          <span className="truncate">{project ? project.name : 'Transverse'}</span>
                          {note.meetingDate ? (
                            <span className="shrink-0 tk-tabular">{note.meetingDate}</span>
                          ) : null}
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Éditeur de la note active */}
        {selectedNote ? (
          <NoteEditorPanel
            key={selectedNote.id}
            note={selectedNote}
            projects={projects}
            topics={topics}
            onSave={async (patch) => {
              await updateNote.mutateAsync({ id: selectedNote.id, ...patch })
            }}
            onDelete={async () => {
              await deleteNote.mutateAsync({ id: selectedNote.id })
              setSelectedId(null)
            }}
            onConvertToTask={async (title) => {
              await createTask.mutateAsync({
                projectId: selectedNote.projectId,
                sourceNoteId: selectedNote.id,
                title,
                topicIds: selectedNote.topicIds,
              })
            }}
          />
        ) : (
          <Card accent>
            <p className="text-sm text-fg-2">{t.notes.emptySelection}</p>
          </Card>
        )}
      </div>
    </>
  )
}

function NoteEditorPanel({
  note,
  projects,
  topics,
  onSave,
  onDelete,
  onConvertToTask,
}: {
  note: NoteSummary
  projects: readonly { id: string; name: string }[]
  topics: readonly TransverseTopicSummary[]
  onSave: (patch: {
    title: string
    projectId: string | null
    bodyMarkdown: string
    meetingDate: string | null
    participants: string[]
    pinned: boolean
    topicIds: string[]
  }) => Promise<void>
  onDelete: () => Promise<void>
  onConvertToTask: (title: string) => Promise<void>
}) {
  const t = useT()
  const [title, setTitle] = useState(note.title)
  const [projectId, setProjectId] = useState<string | null>(note.projectId)
  const [meetingDate, setMeetingDate] = useState(note.meetingDate ?? '')
  const [participantsText, setParticipantsText] = useState(note.participants.join(', '))
  const [pinned, setPinned] = useState(note.pinned)
  const [topicIds, setTopicIds] = useState<string[]>(note.topicIds)
  const [bodyMarkdown, setBodyMarkdown] = useState(note.bodyMarkdown)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const aiConfig = useAiConfig()
  const [reformatting, setReformatting] = useState(false)
  const [reformatProposal, setReformatProposal] = useState<string | null>(null)
  const [reformatError, setReformatError] = useState<string | null>(null)

  // Reformatage par l'IA : une proposition à relire, appliquée au brouillon seulement sur choix.
  const reformatWithAi = async () => {
    setReformatting(true)
    setReformatError(null)
    try {
      const outcome = await getApi().ai.reformatNote({
        projectId: projectId,
        title: title.trim() || note.title,
        bodyMarkdown,
      })
      if (outcome.ok) setReformatProposal(outcome.markdown)
      else setReformatError(t.ai.errors[outcome.reason])
    } finally {
      setReformatting(false)
    }
  }

  const saveNow = async () => {
    const trimmed = title.trim()
    if (!trimmed) return
    setSaving(true)
    try {
      await onSave({
        title: trimmed,
        projectId,
        bodyMarkdown,
        meetingDate: meetingDate || null,
        participants: participantsText
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        pinned,
        topicIds,
      })
      setStatusMessage('Note enregistrée.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Card accent>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            aria-label={t.notes.fields.title}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-lg font-semibold text-fg focus:outline-none"
          />
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              iconOnly
              aria-pressed={pinned}
              aria-label={pinned ? 'Désépingler' : 'Épingler'}
              title={pinned ? 'Désépingler' : 'Épingler'}
              onClick={() => setPinned((prev) => !prev)}
            >
              <Pin size={15} aria-hidden className={pinned ? 'text-gold' : ''} />
            </Button>
            <Button
              variant="ghost"
              iconOnly
              aria-label="Supprimer la note"
              onClick={() => void onDelete()}
            >
              <Trash2 size={15} aria-hidden />
            </Button>
            <Button
              variant="primary"
              disabled={saving || !title.trim()}
              onClick={() => void saveNow()}
            >
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">
              {t.notes.fields.project}
            </label>
            <select
              aria-label={t.notes.fields.project}
              value={projectId ?? ''}
              onChange={(event) => setProjectId(event.target.value || null)}
              className="h-8 w-full rounded-md border border-border-strong bg-surface-2 px-2 text-xs text-fg"
            >
              <option value="">{t.notes.fields.noProject}</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-muted">
              <Calendar size={11} aria-hidden />
              {t.notes.fields.meetingDate}
            </label>
            <input
              type="date"
              aria-label={t.notes.fields.meetingDate}
              value={meetingDate}
              onChange={(event) => setMeetingDate(event.target.value)}
              className="h-8 w-full rounded-md border border-border-strong bg-surface-2 px-2 text-xs text-fg"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">
              {t.notes.fields.participants}
            </label>
            <input
              aria-label={t.notes.fields.participants}
              value={participantsText}
              onChange={(event) => setParticipantsText(event.target.value)}
              placeholder="Alice, Marc, Yannick…"
              className="h-8 w-full rounded-md border border-border-strong bg-surface-2 px-2.5 text-xs text-fg"
            />
          </div>
        </div>

        {topics.length > 0 ? (
          <div className="mt-3">
            <span className="mb-1 block text-[11px] font-medium text-muted">
              {t.notes.fields.topics}
            </span>
            <TopicPicker topics={topics} selectedIds={topicIds} onChange={setTopicIds} />
          </div>
        ) : null}

        {statusMessage ? (
          <div className="mt-3 flex items-center gap-1.5 text-xs text-teal">
            <CheckCircle2 size={13} aria-hidden />
            <Badge>{statusMessage}</Badge>
          </div>
        ) : null}
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {reformatError ? (
          <p role="alert" className="mr-auto text-xs text-danger">
            {reformatError}
          </p>
        ) : null}
        <Button
          variant="secondary"
          disabled={reformatting || !aiConfig?.ready || bodyMarkdown.trim() === ''}
          title={
            aiConfig?.ready
              ? 'Reformate la note avec le contexte du projet (proposition à relire)'
              : 'Configure l’IA dans les paramètres pour reformater une note'
          }
          onClick={() => void reformatWithAi()}
        >
          {reformatting ? (
            <Loader2 size={13} className="animate-spin" aria-hidden />
          ) : (
            <Sparkles size={13} aria-hidden />
          )}
          {reformatting ? 'Reformatage…' : 'Reformater avec l’IA'}
        </Button>
      </div>

      {reformatProposal !== null ? (
        <Card accent>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-fg">Proposition de reformatage</p>
              <p className="text-xs text-muted">
                Rien n’est enregistré : applique la proposition au brouillon, puis enregistre si
                elle te convient.
              </p>
            </div>
            <TextDiffView
              before={bodyMarkdown}
              after={reformatProposal}
              context={2}
              className="max-h-[50vh]"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setReformatProposal(null)}>
                Rejeter
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setBodyMarkdown(reformatProposal)
                  setReformatProposal(null)
                  setStatusMessage('Reformatage appliqué au brouillon.')
                }}
              >
                Appliquer au brouillon
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      <RichMarkdownEditor
        value={bodyMarkdown}
        onChange={(next) => {
          setBodyMarkdown(next)
          setStatusMessage(null)
        }}
        onConvertToTask={(taskTitle) => {
          void onConvertToTask(taskTitle).then(() =>
            setStatusMessage(t.notes.editor.convertedFeedback),
          )
        }}
      />
    </div>
  )
}
