/**
 * Lien de contenu (notes, documentation, réponses IA) que l'utilisateur peut ouvrir d'un clic
 * dans son navigateur système : HTTPS uniquement, sans identifiants intégrés à l'URL.
 * Vérifié côté renderer (lien cliquable ou non) ET côté `main` avant `shell.openExternal`.
 */
export function isOpenableLinkUrl(rawUrl: string): boolean {
  if (rawUrl.length > 2048) return false
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return false
  }
  return url.protocol === 'https:' && url.username === '' && url.password === ''
}
