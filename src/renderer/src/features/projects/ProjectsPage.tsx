import { CalendarClock, CheckSquare, FileText, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useLocation } from 'wouter'
import type { ProjectStatus } from '@shared/workspace/model'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { useT } from '../../i18n'
import { useWorkspaceQuery } from '../../lib/workspace'
import { ProjectFormDialog } from './ProjectFormDialog'

type StatusFilter = 'all' | ProjectStatus

export default function ProjectsPage() {
  const t = useT()
  const [, navigate] = useLocation()
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)

  const projectsQuery = useWorkspaceQuery('projectsList', { includeArchived: true })
  const topicsQuery = useWorkspaceQuery('topicsList', { includeArchived: true })
  const topics = useMemo(() => topicsQuery.data ?? [], [topicsQuery.data])
  const topicMap = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics])

  const filtered = useMemo(() => {
    const list = projectsQuery.data ?? []
    const needle = search.trim().toLowerCase()
    return list.filter((project) => {
      if (filter === 'all' && project.status === 'archived') return false
      if (filter !== 'all' && project.status !== filter) return false
      if (!needle) return true
      return (
        project.name.toLowerCase().includes(needle) ||
        project.code.toLowerCase().includes(needle) ||
        project.aliases.some((alias) => alias.toLowerCase().includes(needle))
      )
    })
  }, [projectsQuery.data, filter, search])

  return (
    <>
      <PageHeader
        title={t.projects.title}
        subtitle={t.projects.subtitle}
        actions={
          <Button variant="primary" onClick={() => setDialogOpen(true)}>
            <Plus size={16} aria-hidden />
            {t.projects.newProject}
          </Button>
        }
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Filtrer les projets par statut"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t.projects.filters.all },
            { value: 'active', label: t.projects.filters.active },
            { value: 'paused', label: t.projects.filters.paused },
            { value: 'done', label: t.projects.filters.done },
            { value: 'archived', label: t.projects.filters.archived },
          ]}
        />
        <div className="relative w-full sm:w-64">
          <Search
            size={14}
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t.projects.searchPlaceholder}
            className="h-8 w-full rounded-md border border-border-strong bg-surface pr-3 pl-8 text-xs text-fg"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card accent>
          <p className="text-sm text-fg-2">{t.projects.empty}</p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((project) => (
            <Link
              key={project.id}
              href={`/projects/${project.id}`}
              className="tk-card group block overflow-hidden p-5 transition-colors hover:border-border-strong"
            >
              <span
                aria-hidden
                className="absolute inset-x-0 top-0 h-[3px]"
                style={{ backgroundColor: project.color }}
              />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-base font-semibold text-fg group-hover:text-pink">
                      {project.name}
                    </h2>
                    {project.code ? <Badge>{project.code}</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{t.projects.statuses[project.status]}</p>
                </div>
              </div>

              {project.description ? (
                <p className="mt-2.5 line-clamp-2 text-xs text-fg-2">{project.description}</p>
              ) : null}

              {project.topicIds.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {project.topicIds.map((topicId) => {
                    const topic = topicMap.get(topicId)
                    if (!topic) return null
                    return (
                      <span
                        key={topicId}
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2 py-0.5 text-[11px] text-fg-2"
                      >
                        <span
                          aria-hidden
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: topic.color }}
                        />
                        {topic.name}
                      </span>
                    )
                  })}
                </div>
              ) : null}

              <div className="mt-4 flex items-center gap-4 border-t border-border pt-3 text-xs text-muted tk-tabular">
                <span className="inline-flex items-center gap-1">
                  <CalendarClock size={13} aria-hidden />
                  {project.eventCount} fait{project.eventCount > 1 ? 's' : ''}
                </span>
                <span className="inline-flex items-center gap-1">
                  <FileText size={13} aria-hidden />
                  {project.noteCount} note{project.noteCount > 1 ? 's' : ''}
                </span>
                <span className="inline-flex items-center gap-1">
                  <CheckSquare size={13} aria-hidden />
                  {project.openTaskCount} ouverte{project.openTaskCount > 1 ? 's' : ''}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}

      <ProjectFormDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        topics={topics}
        onSaved={(id) => navigate(`/projects/${id}`)}
      />
    </>
  )
}
