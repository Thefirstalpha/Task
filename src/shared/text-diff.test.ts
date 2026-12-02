import { describe, expect, it } from 'vitest'
import { computeTextDiff, diffLines } from './text-diff'

describe('diffLines', () => {
  it('ne signale aucun changement pour deux textes identiques', () => {
    const lines = diffLines('a\nb\nc', 'a\nb\nc')
    expect(lines.every((l) => l.kind === 'context')).toBe(true)
    expect(lines).toHaveLength(3)
  })

  it('détecte ajouts, suppressions et numérote les lignes', () => {
    const lines = diffLines('titre\nancien\nfin', 'titre\nnouveau\nsuite\nfin')
    expect(lines.map((l) => `${l.kind}:${l.text}`)).toEqual([
      'context:titre',
      'removed:ancien',
      'added:nouveau',
      'added:suite',
      'context:fin',
    ])
    expect(lines[1]).toMatchObject({ oldLine: 2 })
    expect(lines[1]?.newLine).toBeUndefined()
    expect(lines[3]).toMatchObject({ newLine: 3 })
    expect(lines[4]).toMatchObject({ oldLine: 3, newLine: 4 })
  })

  it('gère un texte d’origine vide et normalise les fins de ligne', () => {
    expect(diffLines('', 'a\r\nb').map((l) => l.kind)).toEqual(['added', 'added'])
    expect(diffLines('a\r\nb', 'a\nb').every((l) => l.kind === 'context')).toBe(true)
  })
})

describe('computeTextDiff', () => {
  it('masque les longues plages inchangées et compte les lignes modifiées', () => {
    const before = Array.from({ length: 30 }, (_, i) => `ligne ${i + 1}`)
    const after = [...before]
    after[1] = 'ligne 2 modifiée'
    after.splice(25, 0, 'insertion')
    const diff = computeTextDiff(before.join('\n'), after.join('\n'), 2)
    expect(diff.added).toBe(2)
    expect(diff.removed).toBe(1)
    expect(diff.hunks).toHaveLength(2)
    expect(diff.hunks[0]?.lines[0]?.text).toBe('ligne 1')
    expect(diff.hunks[1]?.lines.some((l) => l.kind === 'added' && l.text === 'insertion')).toBe(
      true,
    )
  })

  it('ne renvoie aucun bloc quand rien ne change', () => {
    expect(computeTextDiff('x\ny', 'x\ny')).toEqual({ hunks: [], added: 0, removed: 0 })
  })
})
