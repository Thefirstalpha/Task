import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { getResolvedTheme, useReducedMotion, useResolvedTheme } from './theme'

function ThemeProbe() {
  const theme = useResolvedTheme()
  const reduced = useReducedMotion()
  return (
    <div data-testid="probe">
      {theme}:{String(reduced)}
    </div>
  )
}

describe('theme hooks', () => {
  it('résout le thème système et prefers-reduced-motion', () => {
    expect(['light', 'dark']).toContain(getResolvedTheme())
    render(<ThemeProbe />)
    expect(screen.getByTestId('probe').textContent).toMatch(/^(light|dark):(true|false)$/)
  })
})
