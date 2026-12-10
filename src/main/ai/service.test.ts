import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiConfigView } from '@shared/ai/model'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { AiConfigStore } from './config-store'
import { AiService } from './service'

function anthropicOkResponse(text: string): Response {
  return new Response(
    JSON.stringify({
      content: [{ type: 'text', text }],
      usage: { input_tokens: 10, output_tokens: 5 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )
}

function makeVault(overrides: Record<string, unknown> = {}) {
  const handlers: Record<string, (input: unknown) => unknown> = {
    projectsList: () => ({
      ok: true,
      value: [
        {
          id: 'p1',
          name: 'Projet Alpha',
          code: 'ALP',
          aliases: ['Alpha'],
          description: 'Desc',
          status: 'active',
          color: '#ff2e93',
          topicIds: [],
          openTaskCount: 1,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ],
    }),
    projectGet: () => ({
      ok: true,
      value: {
        id: 'p1',
        name: 'Projet Alpha',
        code: 'ALP',
        aliases: ['Alpha'],
        description: 'Desc',
        status: 'active',
        color: '#ff2e93',
        topicIds: [],
        openTaskCount: 1,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    }),
    tasksList: () => ({
      ok: true,
      value: [
        {
          id: 't1',
          title: 'Tâche 1',
          description: '',
          projectId: 'p1',
          columnStatus: 'todo',
          priority: 'high',
          dueDate: '2026-12-03',
          dueTime: null,
          waitingOn: '',
          checklist: [],
          topicIds: [],
          position: 0,
          completedAt: null,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ],
    }),
    topicsList: () => ({ ok: true, value: [{ id: 'top1', name: 'Sécurité' }] }),
    notesList: () => ({ ok: true, value: [] }),
    projectDocsList: () => ({ ok: true, value: [] }),
    projectEventsList: () => ({ ok: true, value: [] }),
    workspaceOverview: () => ({
      ok: true,
      value: { pendingInboxCount: 1, activeProjectCount: 1, openTaskCount: 1 },
    }),
    workspaceSearch: () => ({ ok: true, value: [] }),
    scheduledRemindersList: () => ({ ok: true, value: [] }),
    aiUsageRecord: () => ({ ok: true, value: null }),
    sourceGet: () => ({
      ok: true,
      value: {
        id: 's1',
        kind: 'email',
        title: 'Mail COPIL',
        senderOrAuthor: 'alice@example.com',
        participants: [],
        rawText: 'Valider la mise en production vendredi.',
        occurredAt: '2026-12-02',
        status: 'pending',
        attachments: [],
        createdAt: '2026-12-02T00:00:00Z',
        updatedAt: '2026-12-02T00:00:00Z',
      },
    }),
    sourceAnalysisSave: () => ({ ok: true, value: null }),
    briefingGet: () => ({ ok: true, value: null }),
    briefingSave: (input: unknown) => ({
      ok: true,
      value: { ...(input as object), createdAt: '2026-12-03T00:00:00Z' },
    }),
    projectDocProposalSave: () => ({ ok: true, value: null }),
    ...overrides,
  }
  return {
    status: () => ({ state: 'ready' as const, encrypted: true, backend: 'dpapi' as const }),
    workspace: vi.fn(async (method: string, input: unknown) => {
      await Promise.resolve()
      const fn = handlers[method]
      return fn ? fn(input) : { ok: true, value: null }
    }),
  }
}

describe('AiService', () => {
  let dir: string
  let configStore: AiConfigStore

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'task-aisvc-'))
    configStore = await AiConfigStore.open(join(dir, 'ai-config.json'), {
      isAvailable: () => true,
      backend: () => 'dpapi',
      encrypt: (s) => Buffer.from(s, 'utf8'),
      decrypt: (b) => b.toString('utf8'),
    })
    await configStore.update({
      enabled: true,
      provider: 'anthropic',
      authMode: 'token',
      token: 'sk-ant-test',
    })
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('retourne getConfig, updateConfig et détecte les erreurs disabled / vault-unavailable', async () => {
    const svc = new AiService({ config: configStore, vault: makeVault() as never })
    const view: AiConfigView = svc.getConfig()
    expect(view.enabled).toBe(true)

    await svc.updateConfig({ enabled: false })
    expect(await svc.testConnection()).toEqual({ ok: false, reason: 'disabled' })

    await svc.updateConfig({ enabled: true })
    const lockedVault = { status: () => ({ state: 'locked' }), workspace: vi.fn() }
    const lockedSvc = new AiService({ config: configStore, vault: lockedVault as never })
    expect(await lockedSvc.analyzeSource('s1')).toEqual({ ok: false, reason: 'vault-unavailable' })
  })

  it('teste la connexion et analyse une source texte puis une source image désactivée', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(anthropicOkResponse('ok'))
      .mockResolvedValueOnce(
        anthropicOkResponse(
          JSON.stringify({
            splits: [
              {
                title: 'Mise en prod',
                summary: 'Mise en prod',
                target: { kind: 'project', project_id: 'p1' },
                tasks: [{ title: 'Préparer MEP', priority: 'high' }],
              },
            ],
          }),
        ),
      )

    const svc = new AiService({
      config: configStore,
      vault: makeVault() as never,
      fetchImpl: fetchMock,
      isImageAnalysisEnabled: () => false,
    })

    expect(await svc.testConnection()).toEqual({ ok: true })
    expect(await svc.analyzeSource('s1')).toEqual({ ok: true, splitCount: 1 })

    const imageOnlyVault = makeVault({
      sourceGet: () => ({
        ok: true,
        value: {
          id: 's-img',
          kind: 'image',
          title: ' ',
          rawText: '',
          occurredAt: '2026-12-02',
          status: 'pending',
          attachments: [
            { filename: 'cap.png', storageRef: 'cap.png', isImage: true, extractedText: '' },
          ],
          createdAt: '2026-12-02T00:00:00Z',
          updatedAt: '2026-12-02T00:00:00Z',
        },
      }),
    })
    const imgSvc = new AiService({
      config: configStore,
      vault: imageOnlyVault as never,
      fetchImpl: fetchMock,
      isImageAnalysisEnabled: () => false,
    })
    expect(await imgSvc.analyzeSource('s-img')).toEqual({ ok: false, reason: 'images-disabled' })
  })

  it('joint le contexte de travail au prompt système, sans faire échouer l’appel s’il manque', async () => {
    const answer = JSON.stringify({
      splits: [{ title: 'Sujet', summary: 'Résumé', target: { kind: 'transverse' } }],
    })
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(anthropicOkResponse(answer))
      .mockResolvedValueOnce(anthropicOkResponse(answer))
    const systemOf = (call: number): string => {
      const init = fetchMock.mock.calls[call]?.[1]
      return (JSON.parse(init?.body as string) as { system: string }).system
    }

    const withContext = new AiService({
      config: configStore,
      vault: makeVault({
        workContextGet: () => ({
          ok: true,
          value: { contentMarkdown: '## Mon rôle\nArchitecte réseau DDI', updatedAt: 'x' },
        }),
      }) as never,
      fetchImpl: fetchMock,
    })
    expect(await withContext.analyzeSource('s1')).toEqual({ ok: true, splitCount: 1 })
    expect(systemOf(0)).toContain('<contexte_utilisateur>\n## Mon rôle\nArchitecte réseau DDI')
    expect(systemOf(0)).toContain('relèvent de son rôle et de son périmètre')

    const failing = new AiService({
      config: configStore,
      vault: makeVault({
        workContextGet: () => {
          throw new Error('lecture impossible')
        },
      }) as never,
      fetchImpl: fetchMock,
    })
    expect(await failing.analyzeSource('s1')).toEqual({ ok: true, splitCount: 1 })
    expect(systemOf(1)).not.toContain('contexte_utilisateur')
  })

  it('génère le briefing quotidien (cache puis forcé), planifie les rappels, reformate et propose des docs', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        anthropicOkResponse(
          JSON.stringify({
            summary_markdown: '## Priorités\n- Tâche 1',
            highlighted_task_ids: ['t1'],
          }),
        ),
      )
      .mockResolvedValueOnce(
        anthropicOkResponse(
          JSON.stringify({ items: [{ task_id: 't1', line: 'Tâche 1 urgente' }] }),
        ),
      )
      .mockResolvedValueOnce(anthropicOkResponse(JSON.stringify({ markdown: '- Fait clair' })))
      .mockResolvedValueOnce(
        anthropicOkResponse(
          JSON.stringify({
            summary: 'Mise à jour doc',
            operations: [
              {
                kind: 'create_page',
                parent_id: null,
                title: 'Architecture',
                body_markdown: '# Archi',
                reason: 'Initialisation',
              },
            ],
          }),
        ),
      )
      .mockResolvedValueOnce(
        anthropicOkResponse(JSON.stringify({ reply: 'Voici un résumé.', actions: [] })),
      )

    const svc = new AiService({
      config: configStore,
      vault: makeVault() as never,
      fetchImpl: fetchMock,
    })

    const briefing = await svc.generateDailyBriefing(true)
    expect(briefing.ok).toBe(true)

    const cachedSvc = new AiService({
      config: configStore,
      vault: makeVault({
        briefingGet: () => ({
          ok: true,
          value: {
            briefingDate: '2026-12-03',
            summaryMarkdown: 'En cache',
            highlightedTaskIds: [],
            model: 'claude-sonnet-4-5',
            createdAt: '2026-12-03T00:00:00Z',
          },
        }),
      }) as never,
      fetchImpl: fetchMock,
    })
    const cached = await cachedSvc.generateDailyBriefing(false)
    expect(cached.ok && cached.briefing.summaryMarkdown).toBe('En cache')

    const reminders = await svc.planReminders([
      {
        id: 't1',
        title: 'Tâche 1',
        projectName: 'Projet Alpha',
        priority: 'high',
        dueDate: '2026-12-03',
        dueTime: '10:00',
        waitingOn: '',
        columnStatus: 'todo',
        overdue: true,
        minutesUntilDue: -30,
        kind: 'critical',
      },
    ])
    expect(reminders).toHaveLength(1)
    expect(reminders[0]?.taskId).toBe('t1')

    const reformat = await svc.reformatNote({
      projectId: 'p1',
      title: 'Incident',
      bodyMarkdown: 'Fait brut',
      kind: 'fact',
    })
    expect(reformat).toEqual({ ok: true, markdown: '- Fait clair' })

    const docs = await svc.proposeProjectDocs('p1', 'Nouvelle doc')
    expect(docs.ok).toBe(true)
    // Des pages complètes en JSON : la limite de 4096 tokens tronquait la réponse.
    const docsBody = fetchMock.mock.calls[3]?.[1]?.body
    if (typeof docsBody !== 'string') throw new Error('corps de requête attendu')
    expect((JSON.parse(docsBody) as { max_tokens: number }).max_tokens).toBe(16_000)

    const chat = await svc.planChatAction('Où en est-on ?', { route: '/', projectId: 'p1' })
    expect(chat.ok).toBe(true)
    expect(DEFAULT_SETTINGS.taskReminders).toBe(false)
  })
})
