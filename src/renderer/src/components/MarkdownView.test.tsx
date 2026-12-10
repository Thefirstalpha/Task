import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeTaskApi } from '../test/fake-api'
import { MarkdownView } from './MarkdownView'

describe('MarkdownView', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
  })

  it('ouvre les liens HTTPS dans le navigateur système sans naviguer dans l’application', () => {
    const { api } = createFakeTaskApi()
    const openExternal = vi.fn(async () => Promise.resolve(true))
    Object.defineProperty(window, 'task', {
      value: { ...api, app: { ...api.app, openExternal } },
      configurable: true,
    })
    const url = 'https://contoso.sharepoint.com/:p:/r/teams/X/Roadmap.pptx?web=1'
    render(<MarkdownView content={`Voir [Roadmap 2027](${url}) et [local](http://intra/page)`} />)

    const link = screen.getByRole('link', { name: 'Roadmap 2027' })
    expect(link).toHaveAttribute('title', url)
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    fireEvent(link, click)
    expect(click.defaultPrevented).toBe(true)
    expect(openExternal).toHaveBeenCalledWith(url)

    expect(screen.queryByRole('link', { name: 'local' })).toBeNull()
    expect(screen.getByText('local')).toHaveAttribute('title', 'http://intra/page')
  })

  it('en variante document, rend de vrais titres et numérote les listes', () => {
    render(
      <MarkdownView
        variant="document"
        content={[
          '# Vue d’ensemble',
          '',
          '1. Premier',
          '2. Second',
          '',
          'Texte',
          '',
          '1. Nouvelle liste',
        ].join('\n')}
      />,
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Vue d’ensemble' })).toBeInTheDocument()
    expect(screen.getAllByText('1.')).toHaveLength(2)
    expect(screen.getByText('2.')).toBeInTheDocument()
  })

  it('décale les sous-listes et numérote chaque niveau séparément', () => {
    render(
      <MarkdownView
        variant="document"
        content={['1. Premier', '   - Détail', '     - Sous-détail', '2. Second'].join('\n')}
      />,
    )
    const indentOf = (text: string) =>
      screen.getByText(text).parentElement?.parentElement?.style.marginLeft
    expect(indentOf('Premier')).toBe('')
    expect(indentOf('Détail')).toBe('1.25rem')
    expect(indentOf('Sous-détail')).toBe('2.5rem')
    expect(screen.getByText('◦')).toBeInTheDocument()
    expect(screen.getByText('▪')).toBeInTheDocument()
    expect(screen.getByText('2.')).toBeInTheDocument()
  })

  it('affiche les tableaux Markdown sous forme de tableau', () => {
    render(
      <MarkdownView
        content={['| Système | Rôle |', '|---|---|', '| Palominow | **Outil ITSM** |'].join('\n')}
      />,
    )
    const table = screen.getByRole('table')
    expect(screen.getByRole('columnheader', { name: 'Système' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Palominow' })).toBeInTheDocument()
    expect(table.querySelector('strong')?.textContent).toBe('Outil ITSM')
  })
})
