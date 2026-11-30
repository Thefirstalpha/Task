import { describe, expect, it } from 'vitest'
import { buildProjectDocsPrompt, DOCS_SYSTEM_PROMPT, resolveProjectDocProposal } from './docs'

describe('IA documentation projet', () => {
  it('filtre les page_id inconnus et normalise les parent_id hors contexte', () => {
    const known = new Set(['page-1'])
    const resolved = resolveProjectDocProposal(
      {
        summary: 'Mise à jour structurée.',
        operations: [
          {
            kind: 'update_page',
            page_id: 'page-1',
            title: 'Vue d’ensemble',
            body_markdown: '# Vue\n\nContenu à jour.',
            reason: 'Nouvelle tâche terminée',
          },
          {
            kind: 'update_page',
            page_id: 'page-inconnue',
            title: 'Fantôme',
            body_markdown: 'Ignoré',
            reason: 'Invalide',
          },
          {
            kind: 'create_page',
            title: 'Sous-page valide',
            parent_id: 'page-1',
            body_markdown: 'Détails',
            reason: 'Approfondissement',
          },
          {
            kind: 'create_page',
            title: 'Page avec parent inconnu',
            parent_id: 'parent-fantome',
            body_markdown: 'Devient racine',
            reason: 'Fallback racine',
          },
        ],
      },
      known,
    )

    expect(resolved).not.toBeNull()
    expect(resolved?.operations).toHaveLength(3)
    expect(resolved?.operations[0]).toMatchObject({ kind: 'update_page', pageId: 'page-1' })
    expect(resolved?.operations[1]).toMatchObject({ kind: 'create_page', parentId: 'page-1' })
    expect(resolved?.operations[2]).toMatchObject({ kind: 'create_page', parentId: null })
  })

  it('construit un prompt contenant les pages existantes, tâches et événements', () => {
    const prompt = buildProjectDocsPrompt({
      project: {
        id: 'proj-1',
        name: 'Apollo',
        code: 'APL',
        description: 'Refonte',
        status: 'active',
      },
      existingPages: [{ id: 'p1', parentId: null, title: 'Intro', bodyMarkdown: 'Hello' }],
      recentEvents: [
        { occurredAt: '2026-11-25', eventType: 'decision', title: 'Go prod', content: 'Validé' },
      ],
      tasks: [{ title: 'Tester', columnStatus: 'done', priority: 'high', dueDate: null }],
      notes: [{ title: 'CR', bodyMarkdown: 'Notes réunion' }],
    })

    expect(prompt.user).toContain('Apollo')
    expect(prompt.user).toContain('Go prod')
    expect(prompt.user).toContain('Tester')
    expect(DOCS_SYSTEM_PROMPT).toContain(
      "NE CRÉE JAMAIS de page ni de section résumant l'avancement",
    )
  })
})
