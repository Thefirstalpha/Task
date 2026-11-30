import { describe, expect, it } from 'vitest'
import {
  markdownToPlainText,
  parseInlineRuns,
  parseMarkdownToBlocks,
  plainTextFromInline,
  serializeBlocksToMarkdown,
} from './markdown-blocks'

describe('markdown-blocks', () => {
  it('convertit Markdown → blocs → Markdown sans perte de structure', () => {
    const source = [
      '# Compte-rendu',
      '',
      'Décision prise avec **Marc** sur `SSO`.',
      '',
      '- Point 1',
      '- Point 2',
      '',
      '- [ ] Envoyer le mail',
      '- [x] Valider le budget',
      '',
      '> Citation importante',
      '',
      '---',
      '',
      '```ts',
      'const ok = true',
      '```',
    ].join('\n')

    const blocks = parseMarkdownToBlocks(source)
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'bullet',
      'bullet',
      'todo',
      'todo',
      'quote',
      'divider',
      'code',
    ])
    expect(serializeBlocksToMarkdown(blocks)).toBe(source)
  })

  it('analyse les styles inline et extrait un texte propre pour les tâches', () => {
    expect(parseInlineRuns('Voir **urgent** avec `API` et *Paul*')).toEqual([
      { kind: 'text', value: 'Voir ' },
      { kind: 'bold', value: 'urgent' },
      { kind: 'text', value: ' avec ' },
      { kind: 'code', value: 'API' },
      { kind: 'text', value: ' et ' },
      { kind: 'italic', value: 'Paul' },
    ])
    expect(plainTextFromInline('Relancer **Marc** sur `IAM`')).toBe('Relancer Marc sur IAM')
    expect(markdownToPlainText('## Contexte\n\nRevue **PRA** avec `Marc`.\n\n- Point 1')).toBe(
      'Contexte · Revue PRA avec Marc. · Point 1',
    )
    expect(markdownToPlainText('## Contexte\n\nRevue **PRA** avec `Marc`.\n\n- Point 1')).toBe(
      'Contexte · Revue PRA avec Marc. · Point 1',
    )
  })
})
