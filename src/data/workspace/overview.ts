import type {
  ProjectEventSummary,
  TaskPriority,
  TaskSummary,
  WorkspaceExportBundle,
  WorkspaceOverview,
  WorkspaceResult,
} from '@shared/workspace/model'
import type { Db } from '../db/connection'
import { nowIso, ok } from './helpers'
import { listProjectEvents } from './events'
import { listNotes } from './notes'
import { listProjects } from './projects'
import { listTasks } from './tasks'
import { listTopics } from './topics'

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
}

function comparePriorityTasks(a: TaskSummary, b: TaskSummary): number {
  const byPriority = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority]
  if (byPriority !== 0) return byPriority
  const byImportance = b.importance - a.importance
  if (byImportance !== 0) return byImportance
  if (a.dueDate && b.dueDate) {
    const byDue = a.dueDate.localeCompare(b.dueDate)
    if (byDue !== 0) return byDue
  } else if (a.dueDate || b.dueDate) {
    return a.dueDate ? -1 : 1
  }
  return a.position - b.position
}

export function getWorkspaceOverview(db: Db): WorkspaceResult<WorkspaceOverview> {
  const projectsRes = listProjects(db, { includeArchived: false })
  if (!projectsRes.ok) return projectsRes
  const openTasksRes = listTasks(db, { includeDone: false })
  if (!openTasksRes.ok) return openTasksRes
  const notesRes = listNotes(db, { includeArchived: false })
  if (!notesRes.ok) return notesRes

  const inboxRow = db
    .prepare("SELECT count(*) AS total FROM source_item WHERE status = 'pending'")
    .get() as { total: number }

  const projects = projectsRes.value
  const openTasks = openTasksRes.value
  const openStandaloneTasks = openTasks.filter((task) => task.projectId === null)
  const priorityTasks = [...openTasks].sort(comparePriorityTasks).slice(0, 6)

  return ok({
    activeProjectCount: projects.filter((project) => project.status === 'active').length,
    pausedProjectCount: projects.filter((project) => project.status === 'paused').length,
    openTaskCount: openTasks.length,
    standaloneOpenTaskCount: openStandaloneTasks.length,
    noteCount: notesRes.value.length,
    pendingInboxCount: inboxRow.total,
    recentProjects: projects.slice(0, 5),
    openStandaloneTasks: openStandaloneTasks.slice(0, 6),
    priorityTasks,
    recentNotes: notesRes.value.slice(0, 5),
  })
}

export function buildWorkspaceExportBundle(db: Db): WorkspaceExportBundle {
  const projectsRes = listProjects(db, { includeArchived: true })
  const topicsRes = listTopics(db, { includeArchived: true })
  const notesRes = listNotes(db, { includeArchived: true })
  const tasksRes = listTasks(db, { includeDone: true })

  const projects = projectsRes.ok ? projectsRes.value : []
  const events: ProjectEventSummary[] = []
  for (const project of projects) {
    const res = listProjectEvents(db, { projectId: project.id })
    if (res.ok) events.push(...res.value)
  }

  return {
    schemaVersion: 1,
    exportedAt: nowIso(),
    projects,
    topics: topicsRes.ok ? topicsRes.value : [],
    events,
    notes: notesRes.ok ? notesRes.value : [],
    tasks: tasksRes.ok ? tasksRes.value : [],
  }
}

export function renderWorkspaceMarkdownExport(bundle: WorkspaceExportBundle): string {
  const lines: string[] = [
    '# Export Task',
    '',
    `Exporté le ${bundle.exportedAt}`,
    '',
    `- Projets : ${bundle.projects.length}`,
    `- Axes transverses : ${bundle.topics.length}`,
    `- Événements : ${bundle.events.length}`,
    `- Notes : ${bundle.notes.length}`,
    `- Tâches : ${bundle.tasks.length}`,
    '',
  ]

  const projectNames = new Map(bundle.projects.map((p) => [p.id, p.name]))

  if (bundle.projects.length > 0) {
    lines.push('## Projets', '')
    for (const project of bundle.projects) {
      lines.push(
        `### ${project.name}${project.code ? ` (${project.code})` : ''} [${project.status}]`,
      )
      if (project.description) lines.push('', project.description)
      const events = bundle.events.filter((e) => e.projectId === project.id)
      if (events.length > 0) {
        lines.push('', '#### Historique')
        for (const event of events) {
          lines.push(`- **${event.occurredAt}** [${event.eventType}] ${event.title}`)
          if (event.content) lines.push(`  ${event.content.replace(/\r?\n/g, '\n  ')}`)
        }
      }
      lines.push('')
    }
  }

  if (bundle.notes.length > 0) {
    lines.push('## Notes', '')
    for (const note of bundle.notes) {
      const scope = note.projectId ? (projectNames.get(note.projectId) ?? 'Projet') : 'Transverse'
      lines.push(`### ${note.title} (${scope})`)
      if (note.meetingDate) lines.push(`Date : ${note.meetingDate}`)
      if (note.bodyMarkdown) lines.push('', note.bodyMarkdown)
      lines.push('')
    }
  }

  if (bundle.tasks.length > 0) {
    lines.push('## Tâches', '')
    for (const task of bundle.tasks) {
      const done = task.columnStatus === 'done' ? 'x' : ' '
      const scope = task.projectId ? (projectNames.get(task.projectId) ?? 'Projet') : 'Transverse'
      const due = task.dueDate ? ` · échéance ${task.dueDate}` : ''
      lines.push(`- [${done}] ${task.title} _(${scope}${due})_`)
    }
    lines.push('')
  }

  return lines.join('\n')
}
