import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { createFakeTaskApi } from '../test/fake-api'
import { RichMarkdownEditor } from './RichMarkdownEditor'

function Harness({ initial, onConvert }: { initial: string; onConvert?: (title: string) => void }) {
  const [value, setValue] = useState(initial)
  return (
    <div>
      <RichMarkdownEditor value={value} onChange={setValue} onConvertToTask={onConvert} />
      <output data-testid="raw">{value}</output>
    </div>
  )
}

describe('RichMarkdownEditor', () => {
  it('bascule entre Riche et Markdown, coche des tâches et convertit une ligne en tâche', () => {
    const onConvert = vi.fn()
    render(<Harness initial={'## Réunion\n\n- [ ] Relancer **Marc**'} onConvert={onConvert} />)

    // Mode Riche : checkbox interactive et bouton de conversion
    const checkbox = screen.getByRole('checkbox', { name: /Relancer/i })
    expect(checkbox).not.toBeChecked()
    fireEvent.click(checkbox)
    expect(screen.getByTestId('raw').textContent).toContain('- [x] Relancer **Marc**')

    fireEvent.click(screen.getByRole('button', { name: '→ Tâche' }))
    expect(onConvert).toHaveBeenCalledWith('Relancer Marc')

    // Bascule en Markdown brut et édition
    fireEvent.click(screen.getByRole('radio', { name: 'Markdown' }))
    const textarea = screen.getByRole('textbox', { name: 'Contenu Markdown' })
    fireEvent.change(textarea, { target: { value: '# Titre modifié\n\n- Point A' } })

    // Retour en Riche : reflète le Markdown modifié
    fireEvent.click(screen.getByRole('radio', { name: 'Riche' }))
    expect(screen.getByText('Titre modifié')).toBeInTheDocument()
    expect(screen.getByText('Point A')).toBeInTheDocument()
  })

  it('ouvre un lien sans passer la ligne en édition et conserve le Markdown', () => {
    const { api } = createFakeTaskApi()
    const openExternal = vi.fn(async () => Promise.resolve(true))
    Object.defineProperty(window, 'task', {
      value: { ...api, app: { ...api.app, openExternal } },
      configurable: true,
    })
    const source = 'Voir [Roadmap 2027](https://contoso.sharepoint.com/r.pptx)'
    render(<Harness initial={source} />)

    fireEvent.click(screen.getByRole('link', { name: 'Roadmap 2027' }))
    expect(openExternal).toHaveBeenCalledWith('https://contoso.sharepoint.com/r.pptx')
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByTestId('raw').textContent).toBe(source)
    Reflect.deleteProperty(window, 'task')
  })

  it('imbrique une puce avec Tab, la remonte avec Maj+Tab et conserve le niveau sur Entrée', () => {
    render(<Harness initial={'- Parent\n- Enfant'} />)
    const raw = () => screen.getByTestId('raw').textContent

    fireEvent.click(screen.getByText('Enfant'))
    const input = screen.getByDisplayValue('Enfant')
    fireEvent.keyDown(input, { key: 'Tab' })
    expect(raw()).toBe('- Parent\n  - Enfant')

    // Entrée crée une puce au même niveau ; Entrée sur une puce vide la remonte d'un niveau.
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(raw()).toBe('- Parent\n  - Enfant\n  - ')
    fireEvent.keyDown(screen.getByDisplayValue(''), { key: 'Enter' })
    expect(raw()).toBe('- Parent\n  - Enfant\n- ')

    fireEvent.click(screen.getByText('Enfant'))
    fireEvent.keyDown(screen.getByDisplayValue('Enfant'), { key: 'Tab', shiftKey: true })
    expect(raw()).toBe('- Parent\n- Enfant\n- ')
  })

  it('affiche un tableau en mode Riche et l’édite en Markdown au clic', () => {
    render(<Harness initial={['| A | B |', '|---|---|', '| 1 | 2 |'].join('\n')} />)

    expect(screen.getByRole('cell', { name: '2' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier le tableau' }))

    const textarea = screen.getByRole('textbox', { name: 'Tableau Markdown' })
    fireEvent.change(textarea, { target: { value: '| A | B |\n|---|---|\n| 1 | 3 |' } })
    expect(screen.getByTestId('raw').textContent).toBe('| A | B |\n|---|---|\n| 1 | 3 |')

    fireEvent.blur(textarea)
    expect(screen.getByRole('cell', { name: '3' })).toBeInTheDocument()
  })
})
