import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PALETTE } from '@shared/workspace/palette'
import { WORKSPACE_INPUTS } from '@shared/workspace/schemas'
import { closeDatabase, DATABASE_KEY_BYTES, openEncryptedDatabase, type Db } from '../db/connection'
import { migrate } from '../db/migrations'
import { dispatchWorkspace } from './dispatch'

describe('propriétés typées libres (données)', () => {
  let directory: string
  let db: Db
  let projectId: string

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-props-'))
    db = openEncryptedDatabase(join(directory, 'task.sqlite'), randomBytes(DATABASE_KEY_BYTES), {
      create: true,
    })
    migrate(db)
    const project = dispatchWorkspace(db, 'projectCreate', { name: 'DDI', color: PALETTE[0] })
    if (!project.ok) throw new Error('setup failed')
    projectId = project.value.id
  })

  afterEach(async () => {
    closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  const list = (includeHidden = false) => {
    const result = dispatchWorkspace(db, 'entityPropertiesList', {
      entityKind: 'project',
      entityIds: [projectId],
      includeHidden,
    })
    if (!result.ok) throw new Error('list failed')
    return result.value
  }

  it('crée, remplace par clé, liste et supprime sans configuration préalable', () => {
    const set = (key: string, type: 'date' | 'number', value: string | number) =>
      dispatchWorkspace(db, 'entityPropertySet', {
        entityKind: 'project',
        entityId: projectId,
        key,
        type,
        value,
      })
    expect(set('Mise en production', 'date', '2027-03-31').ok).toBe(true)
    expect(set('Budget', 'number', 120_000).ok).toBe(true)
    // Même clé : la valeur et le type sont remplacés, pas dupliqués.
    expect(set('Mise en production', 'date', '2027-04-15').ok).toBe(true)

    expect(list().map((p) => [p.key, p.type, p.value, p.origin])).toEqual([
      ['Budget', 'number', 120_000, 'user'],
      ['Mise en production', 'date', '2027-04-15', 'user'],
    ])

    const keys = dispatchWorkspace(db, 'entityPropertyKeys', { entityKind: 'project' })
    expect(keys.ok && keys.value.map((k) => k.key)).toEqual(['Budget', 'Mise en production'])

    const [first] = list()
    expect(dispatchWorkspace(db, 'entityPropertyDelete', { id: first?.id ?? '' }).ok).toBe(true)
    expect(list()).toHaveLength(1)
  })

  it('refuse une valeur incompatible avec son type dès la validation d’entrée', () => {
    const parsed = WORKSPACE_INPUTS.entityPropertySet.safeParse({
      entityKind: 'project',
      entityId: projectId,
      key: 'Budget',
      type: 'number',
      value: 'beaucoup',
    })
    expect(parsed.success).toBe(false)
    expect(
      dispatchWorkspace(db, 'entityPropertySet', {
        entityKind: 'task',
        entityId: '019abcde-0000-7000-8000-00000000ffff',
        key: 'X',
        type: 'text',
        value: 'y',
      }),
    ).toEqual({ ok: false, error: 'invalid-reference' })
  })

  it('applique les propriétés de l’IA, masque les cachées par défaut et nettoie à la suppression', () => {
    const applied = dispatchWorkspace(db, 'aiChatApply', {
      operations: [
        {
          kind: 'set_property',
          entityKind: 'project',
          entityId: projectId,
          key: 'Domaines',
          type: 'list',
          value: ['IPAM', 'DHCP', 'DNS'],
          visibility: 'visible',
        },
        {
          kind: 'set_property',
          entityKind: 'project',
          entityId: projectId,
          key: 'confiance_classement',
          type: 'number',
          value: 0.8,
          visibility: 'hidden',
        },
      ],
    })
    expect(applied.ok && applied.value.propertyIds).toHaveLength(2)
    expect(list().map((p) => p.key)).toEqual(['Domaines'])
    expect(list(true).map((p) => [p.key, p.visibility, p.origin])).toEqual([
      ['confiance_classement', 'hidden', 'ai'],
      ['Domaines', 'visible', 'ai'],
    ])

    dispatchWorkspace(db, 'projectDelete', { id: projectId })
    const left = db.prepare('SELECT count(*) AS n FROM entity_property').get() as { n: number }
    expect(left.n).toBe(0)
  })
})
