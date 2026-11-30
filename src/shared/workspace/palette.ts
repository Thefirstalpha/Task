/**
 * Palette catégorielle « Vice Sunset » (8 teintes validées daltonisme/contraste, mode clair).
 * Doit rester alignée sur `--tk-series-1` .. `--tk-series-8` dans tokens.css (vérifié par tokens.test.ts).
 */
export const PALETTE = [
  '#dd2a80',
  '#e5690c',
  '#0e9b8f',
  '#dca81c',
  '#7a40da',
  '#cc272e',
  '#0977cb',
  '#278733',
] as const

export type PaletteColor = (typeof PALETTE)[number]
