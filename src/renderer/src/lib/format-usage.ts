const COUNT = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 })
const USD = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
})

/** Nombre de tokens compact (« 1,2 M »). */
export function formatTokens(count: number): string {
  return COUNT.format(count)
}

/** Montant en dollars US, précision adaptée aux petits coûts. */
export function formatUsd(amount: number): string {
  return USD.format(amount)
}
