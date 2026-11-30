import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PALETTE } from '@shared/workspace/palette'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'
import { buildWorkspaceExportBundle, renderWorkspaceMarkdownExport } from './overview'

describe('Workspace repositories & unified timeline', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-ws-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  it('gère projets, axes transverses, tâches autonomes et vue croisée', () => {
    const topicRes = dispatchWorkspace(db, 'topicCreate', {
      name: 'Sécurité',
      color: PALETTE[2],
    })
    expect(topicRes.ok).toBe(true)
    if (!topicRes.ok) return
    const topicId = topicRes.value.id

    // Doublon insensible à la casse refusé
    const dupTopic = dispatchWorkspace(db, 'topicCreate', {
      name: 'sécurité',
      color: PALETTE[0],
    })
    expect(dupTopic).toEqual({ ok: false, error: 'duplicate-name' })

    const projectRes = dispatchWorkspace(db, 'projectCreate', {
      name: 'Migration IAM',
      code: 'IAM',
      aliases: ['Okta', 'SSO'],
      color: PALETTE[0],
      topicIds: [topicId],
    })
    expect(projectRes.ok).toBe(true)
    if (!projectRes.ok) return
    const projectId = projectRes.value.id

    // Tâche autonome sans projet (ex. répondre à Yannick)
    const standalone = dispatchWorkspace(db, 'taskCreate', {
      projectId: null,
      title: 'Répondre au mail de Yannick',
      priority: 'high',
      topicIds: [topicId],
    })
    expect(standalone.ok).toBe(true)

    const standaloneList = dispatchWorkspace(db, 'tasksList', { projectId: null })
    expect(standaloneList.ok).toBe(true)
    if (standaloneList.ok) {
      expect(standaloneList.value).toHaveLength(1)
      expect(standaloneList.value[0]?.projectId).toBeNull()
    }

    const cross = dispatchWorkspace(db, 'topicCrossView', { topicId })
    expect(cross.ok).toBe(true)
    if (cross.ok) {
      expect(cross.value.projects.map((p) => p.id)).toEqual([projectId])
      expect(cross.value.tasks).toHaveLength(1)
    }
  })

  it('agrège l’historique unifié (événements, notes, tâches terminées) et exporte', () => {
    const p = dispatchWorkspace(db, 'projectCreate', {
      name: 'Portail Client',
      color: PALETTE[1],
    })
    if (!p.ok) throw new Error('projectCreate failed')
    const projectId = p.value.id

    const ev = dispatchWorkspace(db, 'projectEventCreate', {
      projectId,
      eventType: 'meeting',
      occurredAt: '2026-11-20',
      title: 'Comité lancement',
      content: 'Validation du périmètre MVP',
      actors: ['Paul', 'Claire'],
    })
    expect(ev.ok).toBe(true)

    const note = dispatchWorkspace(db, 'noteCreate', {
      projectId,
      title: 'CR Atelier UX',
      bodyMarkdown: '## Décisions\n\n- [ ] Préparer maquettes',
      meetingDate: '2026-11-22',
      participants: ['Claire'],
    })
    expect(note.ok).toBe(true)
    if (!note.ok) return

    const task = dispatchWorkspace(db, 'taskCreate', {
      projectId,
      sourceNoteId: note.value.id,
      title: 'Préparer maquettes',
      columnStatus: 'todo',
    })
    expect(task.ok).toBe(true)
    if (!task.ok) return

    // Tâche ouverte pas encore dans l'historique des tâches finies
    const timelineBefore = dispatchWorkspace(db, 'projectTimeline', { projectId })
    expect(timelineBefore.ok).toBe(true)
    if (timelineBefore.ok) {
      expect(timelineBefore.value.map((e) => e.kind)).toEqual(['note', 'event'])
    }

    // Marquer terminée -> apparaît dans la frise chronologique
    const done = dispatchWorkspace(db, 'taskUpdate', {
      id: task.value.id,
      columnStatus: 'done',
    })
    expect(done.ok).toBe(true)

    const timelineAfter = dispatchWorkspace(db, 'projectTimeline', { projectId })
    expect(timelineAfter.ok).toBe(true)
    if (timelineAfter.ok) {
      expect(timelineAfter.value.some((e) => e.kind === 'completed_task')).toBe(true)
    }

    const filtered = dispatchWorkspace(db, 'projectTimeline', {
      projectId,
      query: 'Validation',
    })
    expect(filtered.ok).toBe(true)
    if (filtered.ok) {
      expect(filtered.value).toHaveLength(1)
      expect(filtered.value[0]?.kind).toBe('event')
    }

    const bundle = buildWorkspaceExportBundle(db)
    expect(bundle.projects).toHaveLength(1)
    expect(bundle.events).toHaveLength(1)
    expect(bundle.notes).toHaveLength(1)
    expect(bundle.tasks).toHaveLength(1)

    const md = renderWorkspaceMarkdownExport(bundle)
    expect(md).toContain('# Export Task')
    expect(md).toContain('Portail Client')
    expect(md).toContain('[x] Préparer maquettes')
  })
})
