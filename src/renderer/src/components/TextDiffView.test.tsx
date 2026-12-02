import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TextDiffView } from './TextDiffView'

describe('TextDiffView', () => {
  it('affiche les lignes ajoutées et supprimées en texte brut', () => {
    render(
      <TextDiffView
        before={'# Titre\nAncienne ligne\nFin'}
        after={'# Titre\n<b>Nouvelle</b>\nFin'}
      />,
    )
    expect(
      screen.getByRole('table', { name: /1 ligne\(s\) ajoutée\(s\), 1 supprimée/ }),
    ).toBeInTheDocument()
    expect(screen.getByRole('row', { name: 'Supprimé' })).toHaveTextContent('Ancienne ligne')
    const added = screen.getByRole('row', { name: 'Ajouté' })
    expect(added).toHaveTextContent('<b>Nouvelle</b>')
    expect(added.querySelector('b')).toBeNull()
  })

  it('indique l’absence de modification', () => {
    render(<TextDiffView before="identique" after="identique" />)
    expect(screen.getByText('Aucune modification du contenu.')).toBeInTheDocument()
  })
})
