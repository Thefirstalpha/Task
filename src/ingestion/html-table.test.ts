import { describe, expect, it } from 'vitest'
import { htmlToStructuredText } from './html-sanitize'

describe('tableaux HTML (copie depuis Excel)', () => {
  it('convertit un tableau en Markdown en gardant les colonnes', () => {
    const html = `<html><body><table>
      <tr><td>Système</td><td>Rôle</td><td>Intégration</td></tr>
      <tr><td>Palominow</td><td>Outil ITSM</td><td>Consommateur de l&#39;API DDI</td></tr>
      <tr><td>Network Experience</td><td>Chatbot IA</td><td>Consommateur de l&#39;API DDI</td></tr>
    </table></body></html>`
    const text = htmlToStructuredText(html)
    expect(text).toContain('| Système | Rôle | Intégration |')
    expect(text).toContain('| --- | --- | --- |')
    expect(text).toContain("| Palominow | Outil ITSM | Consommateur de l'API DDI |")
    expect(text.split('\n').filter((l) => l.startsWith('|'))).toHaveLength(4)
  })

  it('échappe les barres verticales et complète les lignes courtes', () => {
    const md = htmlToStructuredText(
      '<table><tr><th>A</th><th>B</th></tr><tr><td>x | y</td></tr></table>',
    )
    expect(md).toContain('| A | B |')
    expect(md).toContain('| x \\| y |  |')
  })

  it('garde le texte autour du tableau', () => {
    const md = htmlToStructuredText('<p>Avant</p><table><tr><td>1</td></tr></table><p>Après</p>')
    expect(md.indexOf('Avant')).toBeLessThan(md.indexOf('| 1 |'))
    expect(md.indexOf('| 1 |')).toBeLessThan(md.indexOf('Après'))
  })
})
