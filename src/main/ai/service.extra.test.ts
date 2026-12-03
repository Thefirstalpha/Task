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
})
