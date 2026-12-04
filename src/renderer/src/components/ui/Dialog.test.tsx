import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Dialog } from './Dialog'

function renderDialog(onClose: () => void) {
  render(
    <Dialog open onClose={onClose} title="Test">
      <input aria-label="Champ" />
    </Dialog>,
  )
  const dialog = screen.getByRole('dialog', { hidden: true })
  return { dialog, input: screen.getByLabelText('Champ') }
}

describe('Dialog', () => {
  it('ne se ferme pas quand une sélection commencée dans un champ est relâchée sur le fond', () => {
    const onClose = vi.fn()
    const { dialog, input } = renderDialog(onClose)

    fireEvent.mouseDown(input)
    fireEvent.click(dialog)

    expect(onClose).not.toHaveBeenCalled()
  })

  it('se ferme sur un clic commencé et terminé sur le fond', () => {
    const onClose = vi.fn()
    const { dialog } = renderDialog(onClose)

    fireEvent.mouseDown(dialog)
    fireEvent.click(dialog)

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
