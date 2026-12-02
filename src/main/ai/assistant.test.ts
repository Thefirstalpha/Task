import { describe, expect, it } from 'vitest'
import {
  buildChatActionPrompt,
  parseChatModelOutput,
  parseChatToolCalls,
  resolveChatPlan,
  resolveDailyBriefing,
} from './assistant'
import type { AnalysisContext } from './proposal'

const P1 = '019abcde-0000-7000-8000-000000000001'
const T1 = '019abcde-0000-7000-8000-000000000002'

const context: AnalysisContext = {
  today: '2026-11-25',
  projects: [{ id: P1, name: 'Migration IAM', code: 'IAM', aliases: [], description: '' }],
  openTasks: [
    {
      id: T1,
      title: 'Audit accès Marc',
      projectName: 'Migration IAM',
      columnStatus: 'in_progress',
      priority: 'high',
      dueDate: '2026-11-30',
    },
  ],
  topics: [],
}

describe('assistant IA (bulle & briefing)', () => {
  it('filtre les identifiants inconnus dans le plan d’actions', () => {
    const plan = resolveChatPlan(
      {
        summary: 'Audit clôturé',
        operations: [
          {
            kind: 'add_project_event',
            project_id: P1,
            event_type: 'meeting',
            occurred_at: '2026-11-25',
            title: 'Audit validé',
            content: 'Validé avec Marc',
          },
          { kind: 'complete_task', task_id: T1 },
          { kind: 'complete_task', task_id: '019abcde-0000-7000-8000-0000000000ff' },
          {
            kind: 'create_task',
            project_id: 'inconnu',
            title: 'Action transverse',
            priority: 'high',
            due_date: 'invalide',
          },
        ],
      },
      context,
      { model: 'm1', generatedAt: '2026-11-25T10:00:00Z' },
    )

    expect(plan?.operations).toHaveLength(3)
    expect(plan?.operations[0]).toMatchObject({ kind: 'add_project_event', projectId: P1 })
    expect(plan?.operations[1]).toEqual({ kind: 'complete_task', taskId: T1 })
    expect(plan?.operations[2]).toMatchObject({
      kind: 'create_task',
      projectId: null,
      dueDate: null,
    })
  })

  it('retient une heure limite valide avec la date, et garde la date si seule l’heure est invalide', () => {
    const plan = resolveChatPlan(
      {
        summary: 'Deux tâches.',
        operations: [
          {
            kind: 'create_task',
            project_id: P1,
            title: 'Envoyer le bilan',
            priority: 'high',
            due_date: '2026-11-25',
            due_time: '12:00',
          },
          {
            kind: 'create_task',
            project_id: P1,
            title: 'Relancer',
            priority: 'medium',
            due_date: '2026-11-26',
            due_time: '25:00',
          },
        ],
      },
      context,
      { model: 'm1', generatedAt: '2026-11-25T10:00:00Z' },
    )
    expect(plan?.operations[0]).toMatchObject({ dueDate: '2026-11-25', dueTime: '12:00' })
    expect(plan?.operations[1]).toMatchObject({ dueDate: '2026-11-26', dueTime: null })
  })

  it('filtre les tâches mises en avant du briefing quotidien', () => {
    const briefing = resolveDailyBriefing(
      {
        summary_markdown: '### Priorités du jour\n- Audit accès Marc',
        highlighted_task_ids: [T1, 'inexistant'],
      },
      new Set([T1]),
    )
    expect(briefing).toEqual({
      summaryMarkdown: '### Priorités du jour\n- Audit accès Marc',
      highlightedTaskIds: [T1],
    })
  })

  it('inclut le projet actif et l’historique dans le prompt de la bulle IA', () => {
    const prompt = buildChatActionPrompt(
      'Oui, priorité haute pour les deux',
      context,
      {
        route: `/projects/${P1}`,
        projectId: P1,
      },
      [
        { role: 'user', content: 'enrichir le data model avec wifi et firewall' },
        { role: 'assistant', content: 'Quelle priorité souhaites-tu pour ces tâches ?' },
      ],
      {
        id: P1,
        name: 'Migration IAM',
        code: 'IAM',
        description: 'Refonte identités et accès réseau',
        docs: [{ title: 'Architecture', bodyMarkdown: 'WiFi 802.1X + Firewall.' }],
        recentEvents: [],
        notes: [],
      },
    )
    expect(prompt.user).toContain('<contexte_page>')
    expect(prompt.user).toContain(P1)
    expect(prompt.user).toContain('Migration IAM')
    expect(prompt.user).toContain('in_progress')
    expect(prompt.user).toContain('<projet_actif_detail>')
    expect(prompt.user).toContain('WiFi 802.1X + Firewall')
    expect(prompt.user).toContain('<historique_conversation>')
    expect(prompt.user).toContain('Quelle priorité souhaites-tu')
  })

  it('extrait proprement le texte même si le JSON du modèle contient des sauts de ligne littéraux', () => {
    const rawWithLiteralNewline =
      '{\n  "summary": "Voici les outils :\n1. **NetBox**\n2. **Prometheus**",\n  "operations": []\n}'
    const plan = parseChatModelOutput(rawWithLiteralNewline, context, {
      model: 'm1',
      generatedAt: '2026-11-25T10:00:00Z',
    })
    expect(plan?.summary).toContain('Voici les outils')
    expect(plan?.summary).not.toContain('"operations"')
    expect(plan?.operations).toEqual([])
  })

  it('valide create_doc_page et update_doc_page contre les IDs connus', () => {
    const DOC1 = '01950000-0000-7000-8000-000000000099'
    const plan = resolveChatPlan(
      {
        summary: 'Documentation mise à jour.',
        operations: [
          {
            kind: 'create_doc_page',
            project_id: P1,
            parent_id: DOC1,
            title: 'Runbook SSO',
            body_markdown: '## Procédure\n\n- Étape 1',
          },
          {
            kind: 'update_doc_page',
            page_id: DOC1,
            title: 'Architecture IAM',
            body_markdown: '## Vue globale\n\nContenu mis à jour.',
          },
          {
            kind: 'update_doc_page',
            page_id: '01950000-0000-7000-8000-999999999999',
            title: 'Invalide',
            body_markdown: 'Ignoré',
          },
        ],
      },
      context,
      { model: 'm1', generatedAt: '2026-11-25T10:00:00Z' },
      new Set([DOC1]),
    )
    expect(plan?.operations).toEqual([
      {
        kind: 'create_doc_page',
        projectId: P1,
        parentId: DOC1,
        title: 'Runbook SSO',
        bodyMarkdown: '## Procédure\n\n- Étape 1',
      },
      {
        kind: 'update_doc_page',
        pageId: DOC1,
        title: 'Architecture IAM',
        bodyMarkdown: '## Vue globale\n\nContenu mis à jour.',
      },
    ])
  })

  it('extrait les appels d’outils en lecture seule et filtre les project_id inconnus', () => {
    const calls = parseChatToolCalls(
      JSON.stringify({
        summary: 'Je consulte le projet…',
        tool_calls: [
          { tool: 'get_project_details', project_id: P1 },
          { tool: 'get_project_details', project_id: '01950000-0000-7000-8000-999999999999' },
          { tool: 'search_workspace', query: 'NetBox' },
          { tool: 'list_standalone_notes' },
        ],
        operations: [],
      }),
      context,
    )
    expect(calls).toEqual([
      { tool: 'get_project_details', projectId: P1 },
      { tool: 'search_workspace', query: 'NetBox' },
      { tool: 'list_standalone_notes' },
    ])

    const prompt = buildChatActionPrompt(
      'Résume le projet',
      context,
      undefined,
      undefined,
      null,
      undefined,
      [
        {
          tool: 'get_project_details',
          input: { project_id: P1 },
          result: { name: 'Migration IAM' },
        },
      ],
    )
    expect(prompt.user).toContain('<resultats_outils>')
    expect(prompt.user).toContain('Migration IAM')
  })
})
