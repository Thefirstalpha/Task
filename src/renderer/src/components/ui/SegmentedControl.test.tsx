import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SegmentedControl } from './SegmentedControl'

describe('SegmentedControl', () => {
  const options = [
    { value: 'kanban', label: 'Kanban' },
    { value: 'list', label: 'Liste' },
  ] as const

  it('gère la sélection au clic et aux flèches du clavier', () => {
    const onChange = vi.fn()
    render(
      <SegmentedControl
        options={options}
        value="kanban"
        onChange={onChange}
        ariaLabel="Mode d'affichage"
      />,
    )

    const group = screen.getByRole('radiogroup', { name: "Mode d'affichage" })
    fireEvent.keyDown(group, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenCalledWith('list')

    fireEvent.click(screen.getByRole('radio', { name: 'Liste' }))
    expect(onChange).toHaveBeenCalledWith('list')
  })
})
