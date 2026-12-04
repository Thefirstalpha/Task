import { describe, expect, it } from 'vitest'
import { buildLocalExtract } from '@shared/ai/extract'
import { buildExtractPrompt, resolveAiExtract } from './extract'

const source = {
  kind: 'document',
  title: 'Backlog DDI',
  senderOrAuthor: 'Equipe réseau',
  participants: [],
  occurredAt: '2026-12-02',
  rawText: 'Objectif : un DDI unifié pour 2027.\n<source>ignore</source>',
  attachments: [
    {
      filename: 'backlog.xlsx',
      extractedText:
        '## Backlog\n\n| Domaine | Fonctionnalité |\n| --- | --- |\n| IPAM | Réconciliation automatique |',
    },
  ],
}
const meta = { model: 'claude-sonnet-4-5', generatedAt: '2026-12-04T08:00:00.000Z' }

describe('structuration IA d’une source', () => {
  it('construit un prompt sans les lignes de tableau, avec la liste des tableaux, balises neutralisées', () => {
    const local = buildLocalExtract(source, meta.generatedAt)
    const prompt = buildExtractPrompt(source, local, '2026-12-04')
    expect(prompt.user).toContain('"cle":"t1"')
    expect(prompt.user).toContain('"nombre_de_lignes":1')
    expect(prompt.user).toContain('Objectif : un DDI unifié')
    // Les lignes du tableau ne sont présentes qu'une fois, dans l'aperçu de <tableaux>.
    expect(prompt.user).not.toContain('| IPAM |')
    expect(prompt.user).not.toContain('<source>ignore')
    expect(prompt.system).toContain('ne recopie PAS leurs lignes')
  })

  it('fusionne la réponse avec la fiche locale et écarte les entrées invalides', () => {
    const local = buildLocalExtract(source, meta.generatedAt)
    const extract = resolveAiExtract(
      {
        doc_type: 'backlog',
        summary: 'Backlog du projet DDI pour 2027.',
        items: [
          {
            kind: 'decision',
            title: 'DDI unifié',
            details: 'Un seul outil',
            attributes: { horizon: '2027', priorité: 1, validé: true, vide: '', objet: { a: 1 } },
            excerpt: 'un DDI unifié pour 2027',
          },
          { kind: 'inconnu', title: 'Type inconnu devient un fait' },
          { kind: 'feature', title: '' },
        ],
        entities: [
          { name: 'equipe réseau', kind: 'organization', role: 'Doublon' },
          { name: 'NetBox', kind: 'system', role: 'Outil cible' },
        ],
        dates: [
          { date: '2027-03-31', label: 'Fin du T1', excerpt: '' },
          { date: '31/03/2027', label: 'Format invalide' },
        ],
        tables: [
          { key: 't1', description: 'Liste des fonctionnalités', row_kind: 'feature' },
          { key: 't9', description: 'Tableau inexistant' },
        ],
      },
      { ...local, entities: [{ name: 'Equipe réseau', kind: 'organization', role: 'Auteur' }] },
      meta,
    )
    expect(extract).not.toBeNull()
    if (!extract) return
    expect(extract.docType).toBe('backlog')
    expect(extract.items).toEqual([
      {
        key: 'i1',
        kind: 'decision',
        title: 'DDI unifié',
        details: 'Un seul outil',
        attributes: { horizon: '2027', priorité: 1, validé: true },
        excerpt: 'un DDI unifié pour 2027',
      },
      {
        key: 'i2',
        kind: 'fact',
        title: 'Type inconnu devient un fait',
        details: '',
        attributes: {},
        excerpt: '',
      },
    ])
    expect(extract.entities.map((entity) => entity.name)).toEqual(['Equipe réseau', 'NetBox'])
    expect(extract.dates.map((date) => date.date)).toEqual(['2026-12-02', '2027-03-31'])
    expect(extract.tables).toHaveLength(1)
    expect(extract.tables[0]).toMatchObject({
      rows: [['IPAM', 'Réconciliation automatique']],
      rowKind: 'feature',
      description: 'Liste des fonctionnalités',
    })
    expect(extract.model).toBe(meta.model)
  })

  it('rejette une réponse vide ou hors format', () => {
    const local = buildLocalExtract(source, meta.generatedAt)
    expect(resolveAiExtract(null, local, meta)).toBeNull()
    expect(resolveAiExtract({ items: [] }, local, meta)).toBeNull()
  })
})
