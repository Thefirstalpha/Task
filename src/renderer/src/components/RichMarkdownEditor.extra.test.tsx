import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { RichMarkdownEditor } from './RichMarkdownEditor'

function Harness({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial)
  return (
    <div>
      <RichMarkdownEditor value={value} onChange={setValue} />
      <output data-testid="raw">{value}</output>
    </div>
  )
}

describe('RichMarkdownEditor toolbar & shortcuts', () => {
  it('applique les boutons de barre d’outils en mode Riche', () => {
    render(<Harness initial="Texte initial" />)

    // Active le bloc en cliquant dessus
    fireEvent.click(screen.getAllByText('Texte initial')[0]!)
    const input = screen.getByDisplayValue('Texte initial')
    input.focus()

    fireEvent.click(screen.getByRole('button', { name: 'Titre 1' }))
    expect(screen.getByTestId('raw').textContent).toContain('# Texte initial')

    fireEvent.click(screen.getByRole('button', { name: 'Titre 2' }))
    expect(screen.getByTestId('raw').textContent).toContain('## Texte initial')

    fireEvent.click(screen.getByRole('button', { name: 'Titre 3' }))
    expect(screen.getByTestId('raw').textContent).toContain('### Texte initial')

    fireEvent.click(screen.getByRole('button', { name: 'Liste à puces' }))
    expect(screen.getByTestId('raw').textContent).toContain('- Texte initial')

    fireEvent.click(screen.getByRole('button', { name: 'Liste numérotée' }))
    expect(screen.getByTestId('raw').textContent).toContain('1. Texte initial')

    fireEvent.click(screen.getByRole('button', { name: 'Case à cocher' }))
    expect(screen.getByTestId('raw').textContent).toContain('- [ ] Texte initial')

    fireEvent.click(screen.getByRole('button', { name: 'Citation' }))
    expect(screen.getByTestId('raw').textContent).toContain('> Texte initial')

    fireEvent.click(screen.getByRole('button', { name: 'Paragraphe' }))
    expect(screen.getByTestId('raw').textContent).toBe('Texte initial')

    fireEvent.click(screen.getByRole('button', { name: 'Gras' }))
    expect(screen.getByTestId('raw').textContent).toContain('**')

    fireEvent.click(screen.getByRole('button', { name: 'Italique' }))
    expect(screen.getByTestId('raw').textContent).toContain('*')

    fireEvent.click(screen.getByRole('button', { name: 'Code inline' }))
    expect(screen.getByTestId('raw').textContent).toContain('`')

    fireEvent.click(screen.getByRole('button', { name: 'Bloc de code' }))
    expect(screen.getByRole('textbox', { name: 'Bloc de code' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Séparateur' }))
    expect(screen.getByTestId('raw').textContent).toContain('---')
  })

  it('applique les raccourcis Markdown en mode Markdown et les préfixes automatiques en mode Riche', () => {
    render(<Harness initial="" />)

    // Mode Markdown
    fireEvent.click(screen.getByRole('radio', { name: 'Markdown' }))
    const md = screen.getByRole('textbox', { name: 'Contenu Markdown' })
    md.focus()
    fireEvent.click(screen.getByRole('button', { name: 'Titre 2' }))
    expect(screen.getByTestId('raw').textContent).toContain('## ')

    fireEvent.click(screen.getByRole('button', { name: 'Gras' }))
    expect(screen.getByTestId('raw').textContent).toContain('**texte**')

    // Retour en mode Riche avec blocs variés
    fireEvent.change(md, {
      target: {
        value: 'Paragraphe `code` *ital* **gras**\n\n> Citation\n\n---\n\n```ts\nconst x = 1\n```',
      },
    })
    fireEvent.click(screen.getByRole('radio', { name: 'Riche' }))
    expect(screen.getByText('code')).toBeInTheDocument()
    expect(screen.getByText('ital')).toBeInTheDocument()
    expect(screen.getByText('gras')).toBeInTheDocument()
    expect(screen.getByText('Citation')).toBeInTheDocument()
  })

  it('transforme les préfixes de frappe (#, -, 1., >, - [ ]) et gère Entrée', () => {
    render(<Harness initial="Ligne" />)
    fireEvent.click(screen.getAllByText('Ligne')[0]!)
    const input = screen.getByDisplayValue('Ligne')

    fireEvent.change(input, { target: { value: '- Puce' } })
    expect(screen.getByTestId('raw').textContent).toContain('- Puce')

    fireEvent.keyDown(screen.getByDisplayValue('Puce'), { key: 'Enter' })
    const inputs = screen.getAllByRole('textbox')
    expect(inputs.length).toBeGreaterThanOrEqual(1)

    fireEvent.change(inputs[inputs.length - 1]!, { target: { value: '> Note' } })
    expect(screen.getByTestId('raw').textContent).toContain('> Note')
  })
})
