import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WINDOW_CHROME } from '@shared/theme-chrome'
import { PALETTE } from '@shared/workspace/palette'

const tokensCss = readFileSync(resolve('src/renderer/src/styles/tokens.css'), 'utf8')

function readTokens(css: string): Map<string, string> {
  return new Map(
    [...css.matchAll(/(--tk-[\w-]+):\s*([^;]+);/g)].map((match) => [
      match[1] ?? '',
      (match[2] ?? '').trim(),
    ]),
  )
}

const darkStart = tokensCss.indexOf('@media (prefers-color-scheme: dark)')
const themes = [
  ['light', readTokens(tokensCss.slice(0, darkStart))],
  ['dark', readTokens(tokensCss.slice(darkStart))],
] as const

describe('tokens.css', () => {
  it('définit un bloc clair et un bloc sombre', () => {
    expect(darkStart).toBeGreaterThan(0)
  })

  it.each(themes)('reste aligné sur les couleurs natives de la fenêtre (%s)', (theme, tokens) => {
    expect(tokens.get('--tk-bg')).toBe(WINDOW_CHROME[theme].background)
    expect(tokens.get('--tk-titlebar')).toBe(WINDOW_CHROME[theme].titleBar)
    expect(tokens.get('--tk-text')).toBe(WINDOW_CHROME[theme].symbol)
  })

  it('associe chaque couleur de la palette Vice Sunset à --tk-series-*', () => {
    const light = themes[0][1]
    PALETTE.forEach((color, index) => {
      expect(light.get(`--tk-series-${index + 1}`)).toBe(color)
    })
  })
})
