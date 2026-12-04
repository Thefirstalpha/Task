import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AiConfigStore } from './config-store'
import { AiService } from './service'

function anthropicText(text: string): Response {
  return new Response(
    JSON.stringify({
      content: [{ type: 'text', text }],
      usage: { input_tokens: 20, output_tokens: 10 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )
}

describe('AiService tool calls & image analysis', () => {
  let dir: string
  let configStore: AiConfigStore

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'task-aiext-'))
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

  it('exécute les appels d’outils dans planChatAction et analyse une image autorisée', async () => {
    await Promise.resolve()
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1er tour chat : demande d'outils
      .mockResolvedValueOnce(
        anthropicText(
          JSON.stringify({
            tool_calls: [
              { tool: 'get_project_details', project_id: 'p1' },
              { tool: 'search_workspace', query: 'budget' },
              { tool: 'list_standalone_notes' },
            ],
          }),
        ),
      )
      // 2e tour chat : réponse finale
      .mockResolvedValueOnce(
        anthropicText(JSON.stringify({ reply: 'Voici les détails du projet.', actions: [] })),
      )
      // Analyse source avec image
      .mockResolvedValueOnce(
        anthropicText(
          JSON.stringify({
            splits: [
              {
                title: 'Capture tableau',
                summary: 'Tableau lu',
                target: { kind: 'project', project_id: 'p1' },
              },
            ],
          }),
        ),
      )

    const vault = {
      status: () => ({ state: 'ready' as const, encrypted: true, backend: 'dpapi' as const }),
      workspace: vi.fn(async (method: string) => {
        await Promise.resolve()
        if (method === 'projectsList') {
          return {
            ok: true,
            value: [
              {
                id: 'p1',
                name: 'Alpha',
                code: 'ALP',
                aliases: [],
                description: '',
                status: 'active',
                color: '#ff2e93',
                topicIds: [],
                openTaskCount: 0,
              },
            ],
          }
        }
        if (method === 'projectGet') {
          return {
            ok: true,
            value: { id: 'p1', name: 'Alpha', code: 'ALP', aliases: [], description: '' },
          }
        }
        if (method === 'sourceGet') {
          return {
            ok: true,
            value: {
              id: 's-img',
              kind: 'image',
              title: 'Capture',
              senderOrAuthor: '',
              participants: [],
              rawText: '',
              occurredAt: '2026-12-03',
              attachments: [
                { filename: 'cap.png', storageRef: 'cap.png', isImage: true, extractedText: '' },
              ],
            },
          }
        }
        return { ok: true, value: [] }
      }),
    }

    const tinyPng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64')
    const svc = new AiService({
      config: configStore,
      vault: vault as never,
      fetchImpl: fetchMock,
      isImageAnalysisEnabled: () => true,
      readImage: () => Promise.resolve(`data:image/png;base64,${tinyPng}`),
    })

    const chatRes = await svc.planChatAction('Détails du projet ?')
    expect(chatRes.ok).toBe(true)

    const imgRes = await svc.analyzeSource('s-img')
    expect(imgRes).toEqual({ ok: true, splitCount: 1 })
  })

  it('lit une source en plusieurs tours d’outils puis impose une réponse finale', async () => {
    const S1 = '019abcde-0000-7000-8000-000000000010'
    const E1 = '019abcde-0000-7000-8000-000000000011'
    const ask = (body: unknown) => anthropicText(JSON.stringify(body))
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ask({ tool_calls: [{ tool: 'get_source', source_id: S1 }] }))
      .mockResolvedValueOnce(
        ask({ tool_calls: [{ tool: 'get_source', source_id: S1, offset: 30_000 }] }),
      )
      .mockResolvedValueOnce(
        // L'appel déjà fait est ignoré, seul get_event est exécuté.
        ask({
          tool_calls: [
            { tool: 'get_source', source_id: S1, offset: 30_000 },
            { tool: 'get_event', event_id: E1 },
          ],
        }),
      )
      .mockResolvedValueOnce(
        ask({
          summary: 'Documentation du backlog prête.',
          tool_calls: [{ tool: 'search_workspace', query: 'encore' }],
          operations: [],
        }),
      )

    const workspace = vi.fn(async (method: string) => {
      await Promise.resolve()
      if (method === 'sourceGet') {
        return {
          ok: true,
          value: {
            id: S1,
            kind: 'document',
            title: 'Backlog DDI',
            senderOrAuthor: '',
            participants: [],
            occurredAt: '2026-12-02',
            status: 'processed',
            rawText: 'IPAM '.repeat(9_000),
            attachments: [],
          },
        }
      }
      if (method === 'projectEventGet') {
        return {
          ok: true,
          value: {
            id: E1,
            projectId: 'p1',
            sourceId: S1,
            eventType: 'update',
            occurredAt: '2026-12-02',
            title: 'Backlog',
            content: 'Résumé',
            actors: [],
          },
        }
      }
      return { ok: true, value: [] }
    })
    const svc = new AiService({
      config: configStore,
      vault: {
        status: () => ({ state: 'ready' as const, encrypted: true, backend: 'dpapi' as const }),
        workspace,
      } as never,
      fetchImpl: fetchMock,
    })

    const res = await svc.planChatAction('Documente le backlog DDI')
    expect(res.ok && res.plan.summary).toBe('Documentation du backlog prête.')
    expect(fetchMock).toHaveBeenCalledTimes(4)
    const calledMethods = workspace.mock.calls.map(([method]) => method)
    expect(calledMethods.filter((m) => m === 'sourceGet')).toHaveLength(2)
    expect(calledMethods.filter((m) => m === 'projectEventGet')).toHaveLength(1)
    expect(calledMethods).not.toContain('workspaceSearch')

    const lastRequestBody = fetchMock.mock.calls[3]?.[1]?.body
    if (typeof lastRequestBody !== 'string') throw new Error('corps de requête attendu')
    const lastBody = JSON.parse(lastRequestBody) as {
      max_tokens: number
      messages: Array<{ content: unknown }>
    }
    expect(lastBody.max_tokens).toBe(16_000)
    expect(JSON.stringify(lastBody.messages)).toContain('Dernier tour')
    expect(JSON.stringify(lastBody.messages)).toContain('suite_offset')
  })
})
