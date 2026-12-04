import { describe, expect, it } from 'vitest'
import { buildLocalExtract, sourceExtractSchema } from './extract'

describe('fiche d’extraction locale', () => {
  const input = {
    kind: 'email',
    senderOrAuthor: 'Alice Martin',
    participants: ['alice martin', 'Bruno'],
    occurredAt: '2026-12-02',
    rawText: 'Bonjour,\n\n| Lot | Échéance |\n| --- | --- |\n| Socle | T1 2027 |\n\nCordialement',
    attachments: [
      {
        filename: 'backlog.xlsx',
        extractedText:
          '## Fonctionnalités\n\n| Domaine | Fonctionnalité | Horizon |\n| --- | --- | --- |\n| IPAM | Réconciliation | T1 |\n| DNS | Zones privées | T2 |\n|  |  |  |\n\n## Vide\n\nPas de tableau.',
      },
      { filename: 'notes.txt', extractedText: 'Aucun tableau ici.' },
    ],
  }

  it('repère les tableaux du corps et des pièces jointes avec leur titre de section', () => {
    const extract = buildLocalExtract(input, '2026-12-02T10:00:00.000Z')
    expect(extract.tables).toEqual([
      {
        key: 't1',
        origin: 'Corps',
        title: '',
        columns: ['Lot', 'Échéance'],
        rows: [['Socle', 'T1 2027']],
        rowKind: null,
        description: '',
      },
      {
        key: 't2',
        origin: 'backlog.xlsx',
        title: 'Fonctionnalités',
        columns: ['Domaine', 'Fonctionnalité', 'Horizon'],
        rows: [
          ['IPAM', 'Réconciliation', 'T1'],
          ['DNS', 'Zones privées', 'T2'],
        ],
        rowKind: null,
        description: '',
      },
    ])
  })

  it('reprend auteur, participants (sans doublon) et date, et reste valide pour le schéma', () => {
    const extract = buildLocalExtract(input, '2026-12-02T10:00:00.000Z')
    expect(extract.docType).toBe('email')
    expect(extract.entities).toEqual([
      { name: 'Alice Martin', kind: 'person', role: 'Auteur' },
      { name: 'Bruno', kind: 'person', role: 'Participant' },
    ])
    expect(extract.dates).toEqual([{ date: '2026-12-02', label: 'Date de la source', excerpt: '' }])
    expect(extract.model).toBe('')
    expect(sourceExtractSchema.safeParse(extract).success).toBe(true)
  })

  it('refuse une fiche dont un élément est invalide', () => {
    const extract = buildLocalExtract(input, '2026-12-02T10:00:00.000Z')
    const invalid = {
      ...extract,
      items: [{ key: 'i1', kind: 'inconnu', title: 'X', details: '', attributes: {}, excerpt: '' }],
    }
    expect(sourceExtractSchema.safeParse(invalid).success).toBe(false)
  })
})
