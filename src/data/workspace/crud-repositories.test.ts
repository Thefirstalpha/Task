import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PALETTE } from '@shared/workspace/palette'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'

describe('Workspace CRUD repositories (projects, notes, events, topics, tasks)', () => {
  let directory: string
  let db: Db

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-crud-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  it('gère le cycle de vie complet des projets, notes, faits et axes transverses', () => {
    const topic1 = dispatchWorkspace(db, 'topicCreate', {
      name: 'Infra',
      description: 'Infrastructure',
      color: PALETTE[0],
    })
    const topic2 = dispatchWorkspace(db, 'topicCreate', {
      name: 'Conformité',
      color: PALETTE[1],
    })
    if (!topic1.ok || !topic2.ok) throw new Error('topicCreate failed')

    expect(
      dispatchWorkspace(db, 'topicUpdate', {
        id: topic1.value.id,
        name: 'Infra Cloud',
        description: 'Cloud et réseau',
        color: PALETTE[2],
        archived: false,
      }),
    ).toEqual({ ok: true, value: null })
    expect(dispatchWorkspace(db, 'topicUpdate', { id: 'missing-id', name: 'X' })).toEqual({
      ok: false,
      error: 'not-found',
    })

    const proj = dispatchWorkspace(db, 'projectCreate', {
      name: 'Migration ERP',
      code: 'ERP',
      aliases: ['SAP'],
      description: 'Bascule Q4',
      status: 'active',
      color: PALETTE[3],
      topicIds: [topic1.value.id],
    })
    if (!proj.ok) throw new Error('projectCreate failed')

    expect(dispatchWorkspace(db, 'projectGet', { id: proj.value.id }).ok).toBe(true)
    expect(dispatchWorkspace(db, 'projectGet', { id: 'missing-id' })).toEqual({
      ok: false,
      error: 'not-found',
    })
    expect(
      dispatchWorkspace(db, 'projectCreate', {
        name: 'Invalide',
        color: PALETTE[0],
        topicIds: ['nonexistent-topic'],
      }),
    ).toEqual({ ok: false, error: 'invalid-reference' })

    expect(
      dispatchWorkspace(db, 'projectUpdate', {
        id: proj.value.id,
        name: 'Migration ERP v2',
        code: 'ERP2',
        aliases: ['SAP-2'],
        description: 'Bascule Q1',
        status: 'paused',
        color: PALETTE[4],
        topicIds: [topic1.value.id, topic2.value.id],
      }),
    ).toEqual({ ok: true, value: null })
    expect(dispatchWorkspace(db, 'projectUpdate', { id: 'missing', name: 'X' })).toEqual({
      ok: false,
      error: 'not-found',
    })

    // Notes : création, filtre par projet/topic, mise à jour, archivage, suppression
    const note1 = dispatchWorkspace(db, 'noteCreate', {
      projectId: proj.value.id,
      title: 'CR Atelier',
      bodyMarkdown: 'Points clés',
      meetingDate: '2026-12-01',
      participants: ['Alice', 'Bob'],
      pinned: true,
      topicIds: [topic1.value.id],
    })
    const note2 = dispatchWorkspace(db, 'noteCreate', {
      projectId: null,
      title: 'Note libre',
      bodyMarkdown: 'Mémo perso',
    })
    if (!note1.ok || !note2.ok) throw new Error('noteCreate failed')

    expect(dispatchWorkspace(db, 'noteCreate', { projectId: 'missing', title: 'Bad' })).toEqual({
      ok: false,
      error: 'invalid-reference',
    })

    const standaloneNotes = dispatchWorkspace(db, 'notesList', { projectId: null })
    expect(standaloneNotes.ok && standaloneNotes.value.length).toBe(1)

    const topicNotes = dispatchWorkspace(db, 'notesList', { topicId: topic1.value.id })
    expect(topicNotes.ok && topicNotes.value.length).toBe(1)

    expect(
      dispatchWorkspace(db, 'noteUpdate', {
        id: note1.value.id,
        projectId: proj.value.id,
        title: 'CR Atelier v2',
        bodyMarkdown: 'Points clés mis à jour',
        meetingDate: '2026-12-02',
        participants: ['Alice'],
        pinned: false,
        archived: true,
        topicIds: [topic2.value.id],
      }),
    ).toEqual({ ok: true, value: null })
    expect(dispatchWorkspace(db, 'noteUpdate', { id: 'missing', title: 'X' })).toEqual({
      ok: false,
      error: 'not-found',
    })
    expect(dispatchWorkspace(db, 'noteGet', { id: 'missing' })).toEqual({
      ok: false,
      error: 'not-found',
    })

    // Faits projet : création, mise à jour, frise avec filtres & recherche, suppression
    const ev = dispatchWorkspace(db, 'projectEventCreate', {
      projectId: proj.value.id,
      eventType: 'decision',
      occurredAt: '2026-12-02',
      title: 'Validation Go/No-Go',
      content: 'Go validé par le COPIL',
      actors: ['Alice', 'DSI'],
      topicIds: [topic1.value.id],
    })
    if (!ev.ok) throw new Error('projectEventCreate failed')

    expect(
      dispatchWorkspace(db, 'projectEventUpdate', {
        id: ev.value.id,
        eventType: 'milestone',
        occurredAt: '2026-12-03',
        title: 'Go confirmé',
        content: 'Go validé définitivement',
        actors: ['DSI'],
        sourceRef: 'ref-1',
        topicIds: [topic2.value.id],
      }),
    ).toEqual({ ok: true, value: null })
    expect(dispatchWorkspace(db, 'projectEventUpdate', { id: 'missing', title: 'X' })).toEqual({
      ok: false,
      error: 'not-found',
    })

    const timeline = dispatchWorkspace(db, 'projectTimeline', {
      projectId: proj.value.id,
      filterKind: 'event',
      query: 'copil',
    })
    expect(timeline.ok && timeline.value.length).toBe(0)
    const timelineMatch = dispatchWorkspace(db, 'projectTimeline', {
      projectId: proj.value.id,
      filterKind: 'all',
      query: 'validé',
    })
    expect(timelineMatch.ok && timelineMatch.value.length).toBe(1)

    // Vue croisée transverse
    const cross = dispatchWorkspace(db, 'topicCrossView', { topicId: topic2.value.id })
    expect(cross.ok && cross.value.events.length).toBe(1)
    expect(dispatchWorkspace(db, 'topicCrossView', { topicId: 'missing' })).toEqual({
      ok: false,
      error: 'not-found',
    })

    // Suppressions
    expect(dispatchWorkspace(db, 'projectEventDelete', { id: ev.value.id })).toEqual({
      ok: true,
      value: null,
    })
    expect(dispatchWorkspace(db, 'projectEventDelete', { id: 'missing' })).toEqual({
      ok: false,
      error: 'not-found',
    })
    expect(dispatchWorkspace(db, 'noteDelete', { id: note2.value.id })).toEqual({
      ok: true,
      value: null,
    })
    expect(dispatchWorkspace(db, 'noteDelete', { id: 'missing' })).toEqual({
      ok: false,
      error: 'not-found',
    })
    expect(dispatchWorkspace(db, 'projectDelete', { id: proj.value.id })).toEqual({
      ok: true,
      value: null,
    })
    expect(dispatchWorkspace(db, 'projectDelete', { id: 'missing' })).toEqual({
      ok: false,
      error: 'not-found',
    })
    expect(dispatchWorkspace(db, 'topicDelete', { id: topic1.value.id })).toEqual({
      ok: true,
      value: null,
    })
    expect(dispatchWorkspace(db, 'topicDelete', { id: 'missing' })).toEqual({
      ok: false,
      error: 'not-found',
    })
  })
})
