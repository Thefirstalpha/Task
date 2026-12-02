import { z } from 'zod'
import type {
  AiChatMessage,
  AiChatOperation,
  AiChatPageContext,
  AiChatPlan,
} from '@shared/ai/model'
import { isValidIsoDate, isValidIsoTime } from '@shared/dates'
import { EVENT_TYPES, TASK_PRIORITIES } from '@shared/workspace/model'
import { extractJsonObject, type AnalysisContext } from './proposal'

export interface ActiveProjectChatDetail {
  id: string
  name: string
  code: string | null
  description: string
  docs: Array<{ id?: string; parentId?: string | null; title: string; bodyMarkdown: string }>
  recentEvents: Array<{ occurredAt: string; eventType: string; title: string; content: string }>
  notes: Array<{ title: string; bodyMarkdown: string }>
  tasks?: Array<{
    id: string
    title: string
    columnStatus: string
    priority: string
    dueDate: string | null
    dueTime?: string | null
    waitingOn: string | null
    description: string
  }>
}

export type AiChatToolCall =
  | { tool: 'get_project_details'; projectId: string }
  | { tool: 'search_workspace'; query: string }
  | { tool: 'list_standalone_notes' }

export interface AiChatToolResult {
  tool: string
  input: Record<string, unknown>
  result: unknown
}

export const CHAT_SYSTEM_PROMPT = `Tu es l'assistant conversationnel intégré d'une application de gestion de projets et de tâches (à la manière d'un agent IA latéral).
Tu échanges avec l'utilisateur au fil d'une discussion multi-tours : tu peux réfléchir avec lui, recommander des outils/approches, répondre à ses questions sur ses projets, poser des questions de clarification, ou proposer des actions concrètes dans ses projets/tâches/notes/documentations.
Tu réponds UNIQUEMENT par un objet JSON valide, sans texte autour ni bloc Markdown :
{
  "summary": "Ta réponse conversationnelle complète en français (analyse, recommandations, questions ou résumé du plan d'actions)",
  "tool_calls": [
    {"tool": "get_project_details", "project_id": "<id projet>"},
    {"tool": "search_workspace", "query": "<mots-clés>"},
    {"tool": "list_standalone_notes"}
  ],
  "operations": [
    {"kind": "add_project_event", "project_id": "<id projet>", "event_type": "email|teams|meeting|decision|milestone|update", "occurred_at": "AAAA-MM-JJ", "title": "...", "content": "..."},
    {"kind": "complete_task", "task_id": "<id tâche ouverte>"},
    {"kind": "create_task", "project_id": "<id projet ou null>", "title": "...", "description": "...", "priority": "low|medium|high|urgent", "due_date": "AAAA-MM-JJ ou null", "due_time": "HH:MM ou null (heure limite locale, seulement si l'utilisateur en parle)"},
    {"kind": "create_note", "project_id": "<id projet ou null>", "title": "...", "body_markdown": "..."},
    {"kind": "create_doc_page", "project_id": "<id projet>", "parent_id": "<id page parente ou null>", "title": "...", "body_markdown": "..."},
    {"kind": "update_doc_page", "page_id": "<id page documentation existante>", "title": "...", "body_markdown": "..."}
  ]
}
Règles strictes :
- N'utilise QUE les project_id, task_id et page_id présents dans <contexte>, <projet_actif_detail>, <documentations_projets> ou <resultats_outils>.
- Si <contexte_page> indique un projet actif (projet_actif_id), appuie-toi sur <projet_actif_detail> (description, documentation, notes, événements) pour répondre avec précision, et rattache par défaut les actions créées à ce projet actif (sauf mention contraire).
- Si l'utilisateur te demande des détails sur un projet qui n'est pas le projet actif (notes, historique, tâches terminées, documentation complète) ou cherche une information précise, appelle les outils nécessaires via "tool_calls" (1 à 3 appels max) avec "operations": [] et un court "summary" d'attente ; tu recevras ensuite <resultats_outils> pour répondre avec précision.
- Dès que tu as les informations nécessaires (ou si <resultats_outils> est déjà fourni), laisse "tool_calls" absent ou vide.
- Si l'utilisateur pose une question ouverte, demande ton avis ou veut discuter/brainstormer (ex. choix d'outils, architecture, priorisation), réponds de manière structurée et utile dans "summary" avec "operations": [].
- Si la demande d'action est ambiguë ou manque de détails importants, laisse "operations": [] et pose 1 à 3 questions ciblées dans "summary".
- Dès qu'une action est demandée avec assez de détails (ou après réponse de l'utilisateur), réponds dans "summary" et propose les opérations dans "operations".`

export function buildChatActionPrompt(
  message: string,
  context: AnalysisContext,
  pageContext?: AiChatPageContext,
  history?: AiChatMessage[],
  activeProjectDetail?: ActiveProjectChatDetail | null,
  globalDocsSummary?: Array<{
    projectId?: string
    projectName: string
    pages: Array<{ id?: string; parentId?: string | null; title: string; bodyMarkdown: string }>
  }>,
  toolResults?: AiChatToolResult[],
): { system: string; user: string } {
  const activeProject = pageContext?.projectId
    ? context.projects.find((p) => p.id === pageContext.projectId)
    : undefined

  const contextJson = JSON.stringify({
    projets: context.projects.map((p) => ({
      id: p.id,
      nom: p.name,
      code: p.code,
      alias: p.aliases,
    })),
    taches_ouvertes: context.openTasks.map((t) => ({
      id: t.id,
      titre: t.title,
      statut: t.columnStatus ?? 'todo',
      priorite: t.priority ?? 'medium',
      echeance: t.dueDate ? (t.dueTime ? `${t.dueDate} ${t.dueTime}` : t.dueDate) : null,
      en_attente_de: t.waitingOn ?? null,
      description: t.description ? t.description.slice(0, 300) : '',
      projet: t.projectName,
    })),
  })
  const pageContextJson = pageContext
    ? `\n<contexte_page>${JSON.stringify({
        route: pageContext.route,
        projet_actif_id: activeProject?.id ?? null,
        projet_actif_nom: activeProject?.name ?? null,
        note_id: pageContext.noteId ?? null,
        source_id: pageContext.sourceId ?? null,
      })}</contexte_page>`
    : ''
  const activeProjectBlock = activeProjectDetail
    ? `\n<projet_actif_detail>${JSON.stringify({
        nom: activeProjectDetail.name,
        code: activeProjectDetail.code,
        description: activeProjectDetail.description,
        taches: (activeProjectDetail.tasks ?? []).slice(0, 60).map((t) => ({
          id: t.id,
          titre: t.title,
          statut: t.columnStatus,
          priorite: t.priority,
          echeance: t.dueDate ? (t.dueTime ? `${t.dueDate} ${t.dueTime}` : t.dueDate) : null,
          en_attente_de: t.waitingOn,
          description: t.description.slice(0, 400),
        })),
        documentation: activeProjectDetail.docs.slice(0, 30).map((d) => ({
          id: d.id ?? null,
          parent_id: d.parentId ?? null,
          titre: d.title,
          contenu: d.bodyMarkdown.slice(0, 4000),
        })),
        evenements_recents: activeProjectDetail.recentEvents.slice(0, 20).map((e) => ({
          date: e.occurredAt,
          type: e.eventType,
          titre: e.title,
          contenu: e.content.slice(0, 600),
        })),
        notes: activeProjectDetail.notes.slice(0, 15).map((n) => ({
          titre: n.title,
          contenu: n.bodyMarkdown.slice(0, 1500),
        })),
      })}</projet_actif_detail>`
    : ''
  const globalDocsBlock =
    !activeProjectDetail && globalDocsSummary && globalDocsSummary.length > 0
      ? `\n<documentations_projets>${JSON.stringify(
          globalDocsSummary.map((item) => ({
            projet_id: item.projectId ?? null,
            projet: item.projectName,
            pages: item.pages.slice(0, 10).map((p) => ({
              id: p.id ?? null,
              parent_id: p.parentId ?? null,
              titre: p.title,
              contenu: p.bodyMarkdown.slice(0, 1500),
            })),
          })),
        )}</documentations_projets>`
      : ''
  const historyBlock =
    history && history.length > 0
      ? `\n<historique_conversation>${JSON.stringify(history)}</historique_conversation>`
      : ''
  const toolResultsBlock =
    toolResults && toolResults.length > 0
      ? `\n<resultats_outils>${JSON.stringify(toolResults)}</resultats_outils>`
      : ''
  return {
    system: CHAT_SYSTEM_PROMPT,
    user: `Date du jour : ${context.today}\n<contexte>${contextJson}</contexte>${pageContextJson}${activeProjectBlock}${globalDocsBlock}${historyBlock}${toolResultsBlock}\nDemande : ${message}`,
  }
}

const shortText = (max: number) =>
  z
    .string()
    .catch('')
    .transform((v) => v.trim().slice(0, max))

const rawOpSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('add_project_event'),
    project_id: z.string().catch(''),
    event_type: z.enum(EVENT_TYPES).catch('update'),
    occurred_at: z.string().nullable().optional().catch(null),
    title: shortText(200),
    content: shortText(20_000),
  }),
  z.object({
    kind: z.literal('complete_task'),
    task_id: z.string().catch(''),
  }),
  z.object({
    kind: z.literal('create_task'),
    project_id: z.string().nullable().optional().catch(null),
    title: shortText(200),
    description: shortText(5_000),
    priority: z.enum(TASK_PRIORITIES).catch('medium'),
    due_date: z.string().nullable().optional().catch(null),
    due_time: z.string().nullable().optional().catch(null),
  }),
  z.object({
    kind: z.literal('create_note'),
    project_id: z.string().nullable().optional().catch(null),
    title: shortText(200),
    body_markdown: shortText(200_000),
  }),
  z.object({
    kind: z.literal('create_doc_page'),
    project_id: z.string().catch(''),
    parent_id: z.string().nullable().optional().catch(null),
    title: shortText(200),
    body_markdown: shortText(200_000),
  }),
  z.object({
    kind: z.literal('update_doc_page'),
    page_id: z.string().catch(''),
    title: shortText(200),
    body_markdown: shortText(200_000),
  }),
])

const rawToolCallSchema = z.discriminatedUnion('tool', [
  z.object({
    tool: z.literal('get_project_details'),
    project_id: z.string().catch(''),
  }),
  z.object({
    tool: z.literal('search_workspace'),
    query: shortText(200),
  }),
  z.object({
    tool: z.literal('list_standalone_notes'),
  }),
])

/** Extrait et valide les appels d'outils en lecture seule demandés par l'assistant. */
export function parseChatToolCalls(answer: string, context: AnalysisContext): AiChatToolCall[] {
  const raw = extractJsonObject(answer.trim())
  if (!raw || typeof raw !== 'object') return []
  const rawCalls = (raw as { tool_calls?: unknown }).tool_calls
  if (!Array.isArray(rawCalls) || rawCalls.length === 0) return []

  const projectIds = new Set(context.projects.map((p) => p.id))
  const calls: AiChatToolCall[] = []
  for (const candidate of rawCalls.slice(0, 10)) {
    if (calls.length >= 3) break
    const parsed = rawToolCallSchema.safeParse(candidate)
    if (!parsed.success) continue
    if (parsed.data.tool === 'get_project_details') {
      if (!projectIds.has(parsed.data.project_id)) continue
      calls.push({ tool: 'get_project_details', projectId: parsed.data.project_id })
    } else if (parsed.data.tool === 'search_workspace') {
      if (!parsed.data.query) continue
      calls.push({ tool: 'search_workspace', query: parsed.data.query })
    } else {
      calls.push({ tool: 'list_standalone_notes' })
    }
  }
  return calls
}

const rawChatOutputSchema = z.object({
  summary: shortText(8_000),
  operations: z.array(z.unknown()).catch([]),
})

/** Valide et rapproche un plan d'actions IA contre les IDs réels de projets, tâches et pages de doc. */
export function resolveChatPlan(
  raw: unknown,
  context: AnalysisContext,
  meta: { model: string; generatedAt: string },
  knownDocPageIds?: ReadonlySet<string>,
): AiChatPlan | null {
  const parsed = rawChatOutputSchema.safeParse(raw)
  if (!parsed.success) return null

  const projectIds = new Set(context.projects.map((p) => p.id))
  const taskIds = new Set(context.openTasks.map((t) => t.id))
  const operations: AiChatOperation[] = []

  for (const candidate of parsed.data.operations.slice(0, 20)) {
    const op = rawOpSchema.safeParse(candidate)
    if (!op.success) continue
    const data = op.data

    if (data.kind === 'add_project_event') {
      if (!projectIds.has(data.project_id) || !data.title) continue
      const occurredAt =
        data.occurred_at && isValidIsoDate(data.occurred_at) ? data.occurred_at : context.today
      operations.push({
        kind: 'add_project_event',
        projectId: data.project_id,
        eventType: data.event_type,
        occurredAt,
        title: data.title,
        content: data.content,
      })
    } else if (data.kind === 'complete_task') {
      if (!taskIds.has(data.task_id)) continue
      operations.push({ kind: 'complete_task', taskId: data.task_id })
    } else if (data.kind === 'create_task') {
      if (!data.title) continue
      const projectId = data.project_id && projectIds.has(data.project_id) ? data.project_id : null
      const dueDate = data.due_date && isValidIsoDate(data.due_date) ? data.due_date : null
      // L'heure n'a de sens qu'avec une date ; une heure invalide ne fait pas perdre la date.
      const dueTime =
        dueDate && data.due_time && isValidIsoTime(data.due_time) ? data.due_time : null
      operations.push({
        kind: 'create_task',
        projectId,
        title: data.title,
        description: data.description,
        priority: data.priority,
        dueDate,
        dueTime,
      })
    } else if (data.kind === 'create_note') {
      if (!data.title) continue
      const projectId = data.project_id && projectIds.has(data.project_id) ? data.project_id : null
      operations.push({
        kind: 'create_note',
        projectId,
        title: data.title,
        bodyMarkdown: data.body_markdown,
      })
    } else if (data.kind === 'create_doc_page') {
      if (!projectIds.has(data.project_id) || !data.title) continue
      const parentId =
        data.parent_id && knownDocPageIds?.has(data.parent_id) ? data.parent_id : null
      operations.push({
        kind: 'create_doc_page',
        projectId: data.project_id,
        parentId,
        title: data.title,
        bodyMarkdown: data.body_markdown,
      })
    } else {
      if (!data.title || !knownDocPageIds?.has(data.page_id)) continue
      operations.push({
        kind: 'update_doc_page',
        pageId: data.page_id,
        title: data.title,
        bodyMarkdown: data.body_markdown,
      })
    }
  }

  if (operations.length === 0 && !parsed.data.summary) return null
  return {
    model: meta.model,
    generatedAt: meta.generatedAt,
    summary: parsed.data.summary || `${operations.length} action(s) proposée(s).`,
    operations,
  }
}

function unescapeJsonStringFragment(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\')
    .trim()
}

/**
 * Parse la réponse brute du modèle pour la discussion IA :
 * 1) JSON strict via `extractJsonObject` + `resolveChatPlan`
 * 2) Réparation des sauts de ligne littéraux dans un JSON quasi-valide
 * 3) Extraction de secours du champ `"summary"` si le JSON reste malformé
 * 4) Sinon texte/Markdown conversationnel direct (`operations: []`)
 */
export function parseChatModelOutput(
  answer: string,
  context: AnalysisContext,
  meta: { model: string; generatedAt: string },
  knownDocPageIds?: ReadonlySet<string>,
): AiChatPlan | null {
  const trimmed = answer.trim()
  if (!trimmed) return null

  const direct = resolveChatPlan(extractJsonObject(trimmed), context, meta, knownDocPageIds)
  if (direct && (direct.summary || direct.operations.length > 0)) {
    return direct
  }

  // Répare les retours à la ligne / tabulations littéraux dans le JSON renvoyé par certains LLM.
  const sanitized = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .replace(/\r?\n/g, '\\n')
    .replace(/\t/g, '\\t')
  const repaired = resolveChatPlan(extractJsonObject(sanitized), context, meta, knownDocPageIds)
  if (repaired && (repaired.summary || repaired.operations.length > 0)) {
    return repaired
  }

  // Si le texte ressemble à du JSON cassé contenant "summary": "...", on extrait le texte lisible.
  if (trimmed.startsWith('{') && trimmed.includes('"summary"')) {
    const match = /"summary"\s*:\s*"((?:\\.|[^"\\])*)"/.exec(trimmed)
    if (match?.[1]) {
      return {
        model: meta.model,
        generatedAt: meta.generatedAt,
        summary: unescapeJsonStringFragment(match[1]),
        operations: [],
      }
    }
  }

  return {
    model: meta.model,
    generatedAt: meta.generatedAt,
    summary: trimmed,
    operations: [],
  }
}

export interface BriefingContextInput {
  today: string
  pendingInboxCount: number
  openTasks: {
    id: string
    title: string
    status: string
    priority: string
    dueDate: string | null
    dueTime?: string | null
    waitingOn: string
    projectName: string | null
  }[]
  activeProjects: { name: string; openTaskCount: number }[]
}

const BRIEFING_SYSTEM_PROMPT = `Tu es l'assistant personnel d'un chef de projet.
Rédige un briefing quotidien synthétique, actionnable et direct en français (Markdown avec ### Priorités du jour, ### Relances & points d'attention, ### Projets actifs).
Réponds UNIQUEMENT en JSON valide :
{
  "summary_markdown": "### Priorités du jour\\n- ...\\n\\n### Relances & points d'attention\\n- ...",
  "highlighted_task_ids": ["<id des 1 à 5 tâches les plus urgentes>"]
}`

export function buildDailyBriefingPrompt(input: BriefingContextInput): {
  system: string
  user: string
} {
  return {
    system: BRIEFING_SYSTEM_PROMPT,
    user: JSON.stringify({
      date: input.today,
      sources_a_classer: input.pendingInboxCount,
      projets_actifs: input.activeProjects.slice(0, 20),
      taches_ouvertes: input.openTasks.slice(0, 60),
    }),
  }
}

const rawBriefingSchema = z.object({
  summary_markdown: shortText(40_000),
  highlighted_task_ids: z.array(z.string()).catch([]),
})

export function resolveDailyBriefing(
  raw: unknown,
  knownTaskIds: ReadonlySet<string>,
): { summaryMarkdown: string; highlightedTaskIds: string[] } | null {
  const parsed = rawBriefingSchema.safeParse(raw)
  if (!parsed.success || !parsed.data.summary_markdown) return null
  const highlightedTaskIds = [
    ...new Set(parsed.data.highlighted_task_ids.filter((id) => knownTaskIds.has(id))),
  ].slice(0, 10)
  return {
    summaryMarkdown: parsed.data.summary_markdown,
    highlightedTaskIds,
  }
}
