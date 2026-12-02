import { describe, expect, it } from 'vitest'
import { buildReformatPrompt, resolveReformattedNote, type NoteReformatContext } from './notes'

const context: NoteReformatContext = {
  projectName: 'Migration IAM',
  projectCode: 'IAM',
  projectAliases: ['SSO'],
  projectDescription: 'Bascule des accès vers le nouvel IdP.',
  docTitles: ['Architecture', 'Glossaire'],
  openTaskTitles: ['Audit accès Marc'],
}

const LONG_NOTE = 'Point important sur la migration des accès. '.repeat(20)

describe('reformatage de note : prompt', () => {
  it('transmet le contexte du projet et la note', () => {
    const prompt = buildReformatPrompt({ title: 'Réunion', bodyMarkdown: 'Décision A', context })
    const payload = JSON.parse(prompt.user) as {
      projet: { nom: string; taches_ouvertes: string[] }
    }
    expect(payload.projet.nom).toBe('Migration IAM')
    expect(payload.projet.taches_ouvertes).toEqual(['Audit accès Marc'])
    expect(prompt.user).toContain('Décision A')
  })

  it('sans projet, le prompt ne contient pas de contexte projet', () => {
    const prompt = buildReformatPrompt({
      title: 'Idée',
      bodyMarkdown: 'Texte',
      context: { ...context, projectName: null },
    })
    expect((JSON.parse(prompt.user) as { projet: unknown }).projet).toBeNull()
  })
})

describe('reformatage de note : validation de la réponse', () => {
  it('accepte un Markdown non vide', () => {
    expect(resolveReformattedNote({ markdown: '## Décisions\n- A' }, 'A')).toBe('## Décisions\n- A')
  })

  it('refuse une réponse absente, vide ou mal formée', () => {
    expect(resolveReformattedNote('texte libre', 'A')).toBeNull()
    expect(resolveReformattedNote({ markdown: '   ' }, 'A')).toBeNull()
    expect(resolveReformattedNote({}, 'A')).toBeNull()
  })

  it('refuse une version manifestement tronquée', () => {
    expect(resolveReformattedNote({ markdown: 'Court' }, LONG_NOTE)).toBeNull()
  })

  it('accepte une note courte même si la réponse est plus petite', () => {
    expect(resolveReformattedNote({ markdown: '- A' }, 'Note courte')).toBe('- A')
  })

  it('utilise un prompt dédié lorsque kind vaut fact', () => {
    const prompt = buildReformatPrompt({
      title: 'Incident réseau',
      bodyMarkdown: 'Coupure VPN 10h-10h15',
      context: {
        projectName: null,
        projectCode: null,
        projectAliases: [],
        projectDescription: '',
        docTitles: [],
        openTaskTitles: [],
      },
      kind: 'fact',
    })
    expect(prompt.system).toContain('fait consigné')
    expect(prompt.user).toContain('titre_fait')
  })
})
