import { describe, expect, it, vi } from 'vitest'
import { buildReminderPrompt, localReminderItems, resolveReminderItems } from '../ai/reminders'
import {
  ROUTINE_COOLDOWN_MS,
  isDueForReminder,
  selectCandidates,
  type ReminderCandidate,
  type ReminderTask,
} from './reminder-rules'
import { ReminderScheduler, hourKeyOf, visibleItems, type ReminderDeps } from './scheduler'
import { classifySharingTitles } from './sharing-detector'

// Mardi 2 décembre 2026, 11:00 local.
const at = (h: number, m = 0) => new Date(2026, 11, 2, h, m).getTime()

const task = (over: Partial<ReminderTask>): ReminderTask => ({
  id: '019abcde-0000-7000-8000-000000000001',
  title: 'Relancer Marc',
  projectName: 'SSO',
  priority: 'medium',
  dueDate: '2026-12-02',
  dueTime: null,
  waitingOn: '',
  columnStatus: 'todo',
  ...over,
})

describe('règles de rappel', () => {
  it('une échéance à 12h un mardi à 11h est « échéance proche », et critique si urgente', () => {
    const [soon] = selectCandidates([task({ dueTime: '12:00' })], at(11))
    expect(soon?.kind).toBe('deadline-soon')
    expect(soon?.minutesUntilDue).toBe(60)

    const [critical] = selectCandidates([task({ dueTime: '12:00', priority: 'urgent' })], at(11))
    expect(critical?.kind).toBe('critical')
  })

  it('ignore les tâches terminées et celles sans échéance ni urgence', () => {
    const list = [
      task({ id: 'a', columnStatus: 'done', dueTime: '12:00' }),
      task({ id: 'b', dueDate: '2026-12-20' }),
      task({ id: 'c', dueDate: null, priority: 'low' }),
    ]
    expect(selectCandidates(list, at(11))).toEqual([])
  })

  it('une tâche urgente sans date reste candidate', () => {
    const [c] = selectCandidates([task({ dueDate: null, priority: 'urgent' })], at(11))
    expect(c?.kind).toBe('routine')
  })

  it('ne répète pas un rappel « échéance proche » pour la même échéance', () => {
    const c = selectCandidates([task({ dueTime: '12:00' })], at(11))[0] as ReminderCandidate
    const prev = {
      lastNotifiedAt: new Date(at(10)).toISOString(),
      lastKind: 'deadline-soon' as const,
      lastDueKey: '2026-12-02 12:00',
    }
    expect(isDueForReminder(c, prev, at(11))).toBe(false)
    expect(isDueForReminder(c, { ...prev, lastDueKey: '2026-12-01 12:00' }, at(11))).toBe(true)
  })

  it('un rappel « échéance proche » n’est pas bloqué par le délai d’un rappel routinier', () => {
    const c = selectCandidates([task({ dueTime: '12:00' })], at(11))[0] as ReminderCandidate
    const routine = {
      lastNotifiedAt: new Date(at(10, 50)).toISOString(),
      lastKind: 'routine' as const,
      lastDueKey: '',
    }
    expect(isDueForReminder(c, routine, at(11))).toBe(true)
  })

  it('un rappel routinier attend le délai de réflexion', () => {
    const c = selectCandidates([task({ priority: 'high' })], at(11))[0] as ReminderCandidate
    const recent = {
      lastNotifiedAt: new Date(at(11) - ROUTINE_COOLDOWN_MS + 60_000).toISOString(),
      lastKind: 'routine' as const,
      lastDueKey: '',
    }
    expect(isDueForReminder(c, recent, at(11))).toBe(false)
    const old = { ...recent, lastNotifiedAt: new Date(at(11) - ROUTINE_COOLDOWN_MS).toISOString() }
    expect(isDueForReminder(c, old, at(11))).toBe(true)
  })
})

describe('réponse de l’IA', () => {
  const ids = new Set(['a', 'b'])

  it('garde uniquement les ids candidats, sans doublon, au plus 3', () => {
    const items = resolveReminderItems(
      {
        items: [
          { task_id: 'x', message: 'inventé' },
          { task_id: 'a', message: 'Finir l’audit' },
          { task_id: 'a', message: 'doublon' },
          { task_id: 'b', message: 'Relancer' },
        ],
      },
      ids,
    )
    expect(items).toEqual([
      { taskId: 'a', message: 'Finir l’audit' },
      { taskId: 'b', message: 'Relancer' },
    ])
  })

  it('refuse une réponse inexploitable', () => {
    expect(resolveReminderItems('texte libre', ids)).toBeNull()
    expect(resolveReminderItems({ items: [{ task_id: 'zzz', message: 'x' }] }, ids)).toBeNull()
  })

  it('le prompt ne contient ni description ni note', () => {
    const c = selectCandidates([task({ dueTime: '12:00' })], at(11))
    const prompt = buildReminderPrompt({ nowLabel: 'x', candidates: c })
    expect(prompt.user).toContain('Relancer Marc')
    expect(prompt.user).not.toMatch(/description|body|note/i)
  })

  it('le repli local reste factuel', () => {
    const c = selectCandidates([task({ dueTime: '12:00' })], at(11))
    expect(localReminderItems(c)[0]?.message).toContain('avant 12:00')
  })
})

describe('détection de partage Teams', () => {
  it('reconnaît la barre de partage en français et en anglais', () => {
    expect(classifySharingTitles(['Conversation', 'Barre de contrôle de partage'])).toBe('sharing')
    expect(classifySharingTitles(['Sharing control bar'])).toBe('sharing')
    expect(classifySharingTitles(['Conversation', 'Paramètres'])).toBe('not-sharing')
    expect(classifySharingTitles([])).toBe('not-sharing')
    expect(classifySharingTitles(null)).toBe('unknown')
  })
})

describe('planificateur', () => {
  // Mock qui renvoie une valeur déjà résolue (sans fonction async vide).
  const resolved = <T>(value: T) => vi.fn(() => Promise.resolve(value))

  const build = (overrides: Partial<ReminderDeps> = {}) => {
    const clock = { now: at(10, 59) }
    const deps: ReminderDeps = {
      isEnabled: () => true,
      isVaultReady: () => true,
      listTasks: resolved([task({ dueTime: '12:00' })]),
      listStates: resolved(new Map()),
      planItems: vi.fn((c: readonly ReminderCandidate[]) =>
        Promise.resolve(c.map((x) => ({ taskId: x.id, message: `Rappel ${x.title}` }))),
      ),
      detectSharing: resolved('not-sharing' as const),
      recordShown: resolved(undefined),
      notify: vi.fn(),
      clock: () => clock.now,
      log: vi.fn(),
      ...overrides,
    }
    return { deps, clock, scheduler: new ReminderScheduler(deps) }
  }

  it('ne tire jamais au démarrage, puis une fois par heure', async () => {
    const { scheduler, clock, deps } = build({ listTasks: resolved([]) })
    expect((await scheduler.tick()).status).toBe('skipped') // démarrage
    clock.now = at(11, 0)
    expect(await scheduler.tick()).toMatchObject({ reason: 'nothing-due' })
    clock.now = at(11, 30)
    expect(await scheduler.tick()).toMatchObject({ reason: 'same-hour' })
    expect(vi.mocked(deps.listTasks)).toHaveBeenCalledTimes(1)
  })

  it('pendant un partage, rien ne s’affiche et rien n’est enregistré', async () => {
    const { scheduler, clock, deps } = build({
      detectSharing: resolved('sharing' as const),
    })
    await scheduler.tick()
    clock.now = at(11, 0)
    // Heure de 11 h : 60 min avant l'échéance de 12 h, donc « échéance proche ».
    const outcome = await scheduler.tick()
    expect(outcome.status).toBe('deferred')
    expect(vi.mocked(deps.notify)).not.toHaveBeenCalled()
    expect(vi.mocked(deps.recordShown)).not.toHaveBeenCalled()
  })

  it('sans information sur le partage, seule une tâche critique s’affiche', () => {
    const items = [
      { taskId: 'r', message: 'routine', kind: 'routine' as const },
      { taskId: 'c', message: 'critique', kind: 'critical' as const },
    ]
    expect(visibleItems(items, 'unknown').map((i) => i.taskId)).toEqual(['c'])
    expect(visibleItems(items, 'sharing')).toEqual([])
    expect(visibleItems(items, 'not-sharing')).toHaveLength(2)
  })

  it('hors partage, notifie et enregistre les rappels affichés', async () => {
    const { scheduler, clock, deps } = build()
    await scheduler.tick()
    clock.now = at(11, 0)
    const outcome = await scheduler.tick()
    expect(outcome).toMatchObject({ status: 'notified', count: 1 })
    expect(vi.mocked(deps.notify)).toHaveBeenCalledWith(
      ['Rappel Relancer Marc'],
      expect.any(String),
    )
    expect(vi.mocked(deps.recordShown)).toHaveBeenCalledWith([
      expect.objectContaining({ kind: 'deadline-soon', dueKey: '2026-12-02 12:00' }),
    ])
  })

  it('désactivé : aucun appel', async () => {
    const { scheduler, clock, deps } = build({ isEnabled: () => false })
    await scheduler.tick()
    clock.now = at(11, 0)
    expect(await scheduler.tick()).toMatchObject({ reason: 'disabled' })
    expect(vi.mocked(deps.listTasks)).not.toHaveBeenCalled()
    expect(vi.mocked(deps.planItems)).not.toHaveBeenCalled()
  })

  it('clé d’heure locale stable', () => {
    expect(hourKeyOf(at(11, 5))).toBe('2026-12-02 11')
    expect(hourKeyOf(at(11, 59))).toBe(hourKeyOf(at(11, 0)))
  })
})
