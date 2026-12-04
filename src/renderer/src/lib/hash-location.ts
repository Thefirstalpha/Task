import { navigate as hashNavigate, useHashLocation } from 'wouter/use-hash-location'

type NavigateOptions = Parameters<typeof hashNavigate>[1]

/**
 * Navigation par hash qui remplace toujours la query de l'URL. Le `navigate` de wouter ne
 * réécrit `location.search` que si la cible contient un `?` : sans ce correctif, quitter
 * `/planning?taskId=…` vers `/planning` laissait `taskId` en place (dialogue impossible à fermer).
 */
export function navigate(to: string, options?: NavigateOptions): void {
  hashNavigate(to.includes('?') ? to : `${to}?`, options)
}

/** Hook de localisation du routeur : celui de wouter, avec la navigation ci-dessus. */
export function useAppLocation(): [string, typeof navigate] {
  const [location] = useHashLocation()
  return [location, navigate]
}

// Le routeur génère les `href` des liens via ce champ (`#/chemin`).
useAppLocation.hrefs = (useHashLocation as unknown as { hrefs: (href: string) => string }).hrefs
