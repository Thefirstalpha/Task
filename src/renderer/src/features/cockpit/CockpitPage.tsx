import {
  CheckCircle2,
  Circle,
  FileText,
  FolderKanban,
  History,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'wouter'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { MarkdownView } from '../../components/MarkdownView'
import { StartupLoader } from '../../components/StartupLoader'
import { todayIsoDate } from '@shared/dates'
import { useT } from '../../i18n'
import { useAiConfig } from '../../lib/ai'
import { getApi } from '../../lib/api'
import { queryClient, useWorkspaceMutation, useWorkspaceQuery } from '../../lib/workspace'
import { ScheduledRemindersCard } from './ScheduledRemindersCard'

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="tk-card p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 text-[26px] font-semibold leading-tight text-fg tk-tabular">{value}</p>
    </div>
  )
}

export default function CockpitPage() {
  const t = useT()
  const aiConfig = useAiConfig()
  const overview = useWorkspaceQuery('workspaceOverview', {})
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const briefingQuery = useWorkspaceQuery('briefingGet', selectedDate ? { date: selectedDate } : {})
  const briefingsQuery = useWorkspaceQuery('briefingsList', {})
  const updateTask = useWorkspaceMutation('taskUpdate')
  const [briefingBusy, setBriefingBusy] = useState(false)
  const [briefingError, setBriefingError] = useState<string | null>(null)

  const data = overview.data
  const briefing = briefingQuery.data
  const todayIso = todayIsoDate()
  const isToday = !selectedDate || selectedDate === todayIso
  // Jours proposés : aujourd'hui (même sans briefing encore) puis les briefings archivés.
  const dates = Array.from(
    new Set([todayIso, ...(briefingsQuery.data ?? []).map((item) => item.briefingDate)]),
  ).sort((a, b) => (a < b ? 1 : -1))

  if (overview.isLoading && !data) {
    return <StartupLoader label="Chargement de l’espace de travail…" />
  }

  const refreshBriefing = async () => {
    setBriefingBusy(true)
    setBriefingError(null)
    try {
      const outcome = await getApi().ai.generateBriefing({ force: true })
      if (!outcome.ok) {
        const base = t.ai.errors[outcome.reason]
        setBriefingError(outcome.detail ? `${base} (${outcome.detail})` : base)
      } else {
        setSelectedDate(null)
        await queryClient.invalidateQueries({ queryKey: ['workspace'] })
      }
    } finally {
      setBriefingBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title={t.cockpit.title}
        subtitle={t.cockpit.subtitle}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/projects" className="tk-btn tk-btn--secondary">
              <Plus size={15} aria-hidden />
              {t.nav.projects}
            </Link>
            <Link href="/notes" className="tk-btn tk-btn--primary">
              <FileText size={15} aria-hidden />
              {t.notes.newNote}
            </Link>
          </div>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatTile label={t.cockpit.activeProjects} value={data?.activeProjectCount ?? 0} />
        <StatTile label={t.cockpit.openTasks} value={data?.openTaskCount ?? 0} />
        <StatTile label={t.cockpit.standaloneTasks} value={data?.standaloneOpenTaskCount ?? 0} />
        <Link href="/inbox" className="block transition-transform hover:-translate-y-0.5">
          <StatTile label={t.cockpit.pendingInbox} value={data?.pendingInboxCount ?? 0} />
        </Link>
        <StatTile label={t.cockpit.notesCount} value={data?.noteCount ?? 0} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card
          accent
          title="Projets récents"
          actions={
            <Link href="/projects" className="text-xs font-medium text-teal hover:underline">
              Tout voir
            </Link>
          }
        >
          {!data || data.recentProjects.length === 0 ? (
            <p className="text-sm text-muted">Aucun projet actif pour le moment.</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.recentProjects.map((project) => (
                <li key={project.id} className="py-2.5">
                  <Link
                    href={`/projects/${project.id}`}
                    className="flex items-center justify-between gap-2 hover:text-pink"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-fg">
                      <FolderKanban
                        size={15}
                        aria-hidden
                        className="shrink-0"
                        style={{ color: project.color }}
                      />
                      <span className="truncate">{project.name}</span>
                      {project.code ? <Badge>{project.code}</Badge> : null}
                    </span>
                    <span className="shrink-0 text-xs text-muted tk-tabular">
                      {project.openTaskCount} tâche{project.openTaskCount > 1 ? 's' : ''}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title={t.cockpit.priorityTasks}
          actions={
            <Link href="/planning" className="text-xs font-medium text-teal hover:underline">
              Ouvrir la planification
            </Link>
          }
        >
          {!data || data.priorityTasks.length === 0 ? (
            <p className="text-sm text-muted">Aucune action ouverte pour le moment.</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.priorityTasks.map((task) => (
                <li key={task.id} className="flex items-center gap-2.5 py-2.5">
                  <button
                    type="button"
                    aria-label="Marquer comme terminée"
                    onClick={() =>
                      void updateTask.mutateAsync({ id: task.id, columnStatus: 'done' })
                    }
                    className="text-muted hover:text-pink"
                  >
                    {task.columnStatus === 'done' ? (
                      <CheckCircle2 size={17} aria-hidden />
                    ) : (
                      <Circle size={17} aria-hidden />
                    )}
                  </button>
                  <Link
                    href={`/planning?taskId=${task.id}`}
                    className="min-w-0 flex-1 truncate text-sm text-fg hover:text-pink"
                  >
                    {task.title}
                  </Link>
                  <span className="text-xs text-muted">{t.tasks.priorities[task.priority]}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card
        className="mt-5"
        accent
        title="Briefing quotidien IA"
        subtitle={
          briefing
            ? `Généré le ${briefing.briefingDate} (${briefing.model})`
            : 'Synthèse actionnable de tes priorités, relances et projets du jour.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {dates.length > 1 ? (
              <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface-1 px-2.5 text-xs text-fg-2 transition-colors hover:border-pink/40 focus-within:border-pink">
                <History size={13} aria-hidden className="shrink-0 text-muted" />
                <span className="sr-only">Briefings précédents</span>
                <select
                  aria-label="Choisir un briefing"
                  value={selectedDate ?? todayIso}
                  onChange={(event) =>
                    setSelectedDate(event.target.value === todayIso ? null : event.target.value)
                  }
                  className="cursor-pointer bg-transparent text-xs font-medium text-fg focus:outline-none"
                >
                  {dates.map((date) => (
                    <option key={date} value={date} className="bg-surface text-fg">
                      {date === todayIso ? `Aujourd’hui (${date})` : date}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {isToday ? (
              <Button
                variant="secondary"
                disabled={briefingBusy || !aiConfig?.ready}
                onClick={() => void refreshBriefing()}
              >
                <RefreshCw size={14} aria-hidden />
                {briefingBusy
                  ? 'Génération…'
                  : briefing
                    ? 'Actualiser le briefing'
                    : 'Générer le briefing'}
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setSelectedDate(null)}>
                Revenir au briefing du jour
              </Button>
            )}
          </div>
        }
      >
        {briefingError ? (
          <p role="alert" className="mb-2 text-xs text-danger">
            {briefingError}
          </p>
        ) : null}
        {briefing ? (
          <>
            {!isToday ? (
              <p className="mb-2 text-[11px] text-muted">
                Briefing archivé du {briefing.briefingDate} (lecture seule).
              </p>
            ) : null}
            <MarkdownView content={briefing.summaryMarkdown} headingVariant="accent" />
          </>
        ) : (
          <p className="flex items-center gap-2 text-xs text-muted">
            <Sparkles size={15} aria-hidden className="shrink-0 text-violet" />
            {aiConfig?.ready
              ? 'Clique sur « Générer le briefing » pour obtenir ton résumé du jour.'
              : t.cockpit.aiSetupHint}
          </p>
        )}
      </Card>

      <ScheduledRemindersCard />
    </>
  )
}
