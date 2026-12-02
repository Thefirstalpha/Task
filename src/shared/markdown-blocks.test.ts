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

  it('reconnaît les liens Markdown, entre chevrons et les URL nues', () => {
    const sharepoint =
      'https://contoso.sharepoint.com/:p:/r/teams/X/Documents%20partages/%5BDDI%5D%20-%20Roadmap.pptx?d=w56&csf=1&web=1&e=QeEMcC'
    expect(
      parseInlineRuns(
        `Une roadmap est disponible dans la présentation [Roadmap 2027](${sharepoint})`,
      ),
    ).toEqual([
      { kind: 'text', value: 'Une roadmap est disponible dans la présentation ' },
      { kind: 'link', value: 'Roadmap 2027', href: sharepoint },
    ])
    expect(parseInlineRuns('Voir https://exemple.fr/page. Puis <https://a.fr/b>')).toEqual([
      { kind: 'text', value: 'Voir ' },
      { kind: 'link', value: 'https://exemple.fr/page', href: 'https://exemple.fr/page' },
      { kind: 'text', value: '. Puis ' },
      { kind: 'link', value: 'https://a.fr/b', href: 'https://a.fr/b' },
    ])
    expect(parseInlineRuns('[Wiki](https://fr.wikipedia.org/wiki/Test_(logiciel)) fin')).toEqual([
      { kind: 'link', value: 'Wiki', href: 'https://fr.wikipedia.org/wiki/Test_(logiciel)' },
      { kind: 'text', value: ' fin' },
    ])
    expect(parseInlineRuns('`[pas](https://lien.fr)`')).toEqual([
      { kind: 'code', value: '[pas](https://lien.fr)' },
    ])
    expect(parseInlineRuns('[note](javascript:alert(1))')).toEqual([
      { kind: 'text', value: '[note](javascript:alert(1))' },
    ])
    expect(plainTextFromInline('Lire [la spec](https://a.fr) **vite**')).toBe('Lire la spec vite')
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
