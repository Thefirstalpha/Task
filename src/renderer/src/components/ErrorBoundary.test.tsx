import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

function Bomb({ explode }: { explode: boolean }) {
  if (explode) throw new Error('boom')
  return <p>Contenu rétabli</p>
}

describe('ErrorBoundary', () => {
  it('affiche l’écran d’erreur et permet de réessayer', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { rerender } = render(
      <ErrorBoundary scope="page">
        <Bomb explode />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText(/Un problème est survenu/i)).toBeInTheDocument()

    rerender(
      <ErrorBoundary scope="page">
        <Bomb explode={false} />
      </ErrorBoundary>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(screen.getByText('Contenu rétabli')).toBeInTheDocument()

    spy.mockRestore()
  })
})
