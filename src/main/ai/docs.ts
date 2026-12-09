import { z } from 'zod'
import type { AiDocPageOperation } from '@shared/ai/model'
import { describeZodIssues } from '@shared/zod-issues'

export interface ProjectDocsPromptContext {
  project: {
    id: string
    name: string
    code: string | null
    description: string
    status: string
  }
  existingPages: Array<{
    id: string
    parentId: string | null
    title: string
    bodyMarkdown: string
  }>
  recentEvents: Array<{
    occurredAt: string
    eventType: string
    title: string
    content: string
  }>
  tasks: Array<{
    title: string
    columnStatus: string
    priority: string
    dueDate: string | null
  }>
  notes: Array<{
    title: string
    bodyMarkdown: string
  }>
  triggerHint?: string
}

const rawDocOperationSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('create_page'),
    title: z.string().trim().min(1).max(200),
    parent_id: z.string().trim().min(1).nullable().optional(),
    body_markdown: z.string().max(200_000),
    reason: z.string().trim().min(1).max(1000),
  }),
  z.strictObject({
    kind: z.literal('update_page'),
    page_id: z.string().trim().min(1),
    title: z.string().trim().min(1).max(200),
    body_markdown: z.string().max(200_000),
    reason: z.string().trim().min(1).max(1000),
  }),
])

const rawDocProposalSchema = z.object({
  summary: z.string().trim().min(1).max(2000),
  operations: z.array(rawDocOperationSchema).max(15),
})

/**
 * L'interface affiche déjà le titre d'une page au-dessus de son contenu : le répéter en tête
 * du Markdown crée un doublon visuel. Règle commune à tous les prompts qui rédigent des pages.
 */
export const DOC_PAGE_BODY_RULE = `Le "body_markdown" d'une page de documentation ne reprend JAMAIS son titre : l'interface affiche déjà "title" au-dessus du contenu. Commence directement par le contenu (paragraphe d'introduction ou première section en "##"), sans titre "#" en tête. Lors d'une mise à jour, retire ce titre s'il figure en tête du contenu actuel.`

export const DOCS_SYSTEM_PROMPT = `Tu es l'architecte documentaire d'une application de gestion de projets.
À partir des informations réelles d'un projet (description, documentation existante, événements récents, tâches, notes), tu proposes des mises à jour structurées de sa documentation façon OneNote (pages principales et sous-pages hiérarchiques en Markdown).
Tu réponds UNIQUEMENT par un objet JSON valide, sans texte autour ni bloc Markdown :
{
  "summary": "Résumé en français des mises à jour proposées et de ce qui a évolué",
  "operations": [
    {
      "kind": "create_page",
      "title": "Titre de la nouvelle page",
      "parent_id": null,
      "body_markdown": "Introduction, sans reprendre le titre...\\n\\n## Première section\\n\\nContenu structuré en Markdown...",
      "reason": "Pourquoi cette page doit être créée"
    },
    {
      "kind": "update_page",
      "page_id": "<id exact d'une page existante>",
      "title": "Titre mis à jour",
      "body_markdown": "Contenu complet mis à jour en Markdown, sans reprendre le titre...",
      "reason": "Ce qui a changé par rapport à la version actuelle"
    }
  ]
}
Règles strictes :
- N'utilise QUE les page_id et parent_id présents dans <documentation_existante>. Si tu crées une page racine, mets "parent_id": null.
- NE CRÉE JAMAIS de page ni de section résumant l'avancement, le statut ou la liste des tâches (à faire, en cours, terminées, prochaines étapes) : le suivi opérationnel est déjà géré dans l'onglet Tâches. Sers-toi des tâches uniquement comme indices de ce qui a évolué dans la compréhension du projet (décision actée, règle précisée, contrainte levée, choix technique validé) pour enrichir la documentation de fond.
- Si la documentation est vide, propose une structure claire de 2 à 4 pages centrées sur la connaissance durable du projet (ex. "Vue d'ensemble", "Architecture & Décisions", "Règles & Spécifications", "Acteurs & Contraintes") adaptée aux données réelles.
- ${DOC_PAGE_BODY_RULE}
- Pour "update_page", fournis le contenu Markdown COMPLET de la page mise à jour en préservant les informations toujours valides.
- Ne modifie pas inutilement les pages qui sont déjà à jour : si rien n'a changé sur le fond, renvoie "operations": [].
- N'invente aucun fait absent du contexte.`

export function buildProjectDocsPrompt(context: ProjectDocsPromptContext): {
  system: string
  user: string
} {
  const payload = {
    projet: context.project,
    documentation_existante: context.existingPages.map((p) => ({
      id: p.id,
      parent_id: p.parentId,
      titre: p.title,
      contenu_markdown: p.bodyMarkdown.slice(0, 6000),
    })),
    evenements_recents: context.recentEvents.slice(0, 25).map((e) => ({
      date: e.occurredAt,
      type: e.eventType,
      titre: e.title,
      contenu: e.content.slice(0, 1200),
    })),
    taches: context.tasks.slice(0, 40).map((t) => ({
      titre: t.title,
      statut: t.columnStatus,
      priorite: t.priority,
      echeance: t.dueDate,
    })),
    notes: context.notes.slice(0, 15).map((n) => ({
      titre: n.title,
      contenu: n.bodyMarkdown.slice(0, 1500),
    })),
    contexte_declencheur: context.triggerHint ?? null,
  }

  return {
    system: DOCS_SYSTEM_PROMPT,
    user: `<contexte_projet>${JSON.stringify(payload)}</contexte_projet>`,
  }
}

/**
 * Motifs de rejet d'une proposition (chemins et règles du schéma, jamais les valeurs reçues),
 * pour le journal ; `undefined` si la proposition est conforme.
 */
export function describeProjectDocProposalIssues(raw: unknown): string | undefined {
  const parsed = rawDocProposalSchema.safeParse(raw)
  if (parsed.success) return undefined
  return describeZodIssues(parsed.error)
}

export function resolveProjectDocProposal(
  raw: unknown,
  knownPageIds: ReadonlySet<string>,
): { summary: string; operations: AiDocPageOperation[]; dropped: number } | null {
  const parsed = rawDocProposalSchema.safeParse(raw)
  if (!parsed.success) return null

  let dropped = 0
  const operations: AiDocPageOperation[] = []
  for (const op of parsed.data.operations) {
    if (op.kind === 'create_page') {
      operations.push({
        kind: 'create_page',
        title: op.title,
        parentId: op.parent_id && knownPageIds.has(op.parent_id) ? op.parent_id : null,
        bodyMarkdown: op.body_markdown,
        reason: op.reason,
      })
    } else if (knownPageIds.has(op.page_id)) {
      operations.push({
        kind: 'update_page',
        pageId: op.page_id,
        title: op.title,
        bodyMarkdown: op.body_markdown,
        reason: op.reason,
      })
    } else {
      dropped++
    }
  }

  return {
    summary: parsed.data.summary,
    operations,
    dropped,
  }
}
