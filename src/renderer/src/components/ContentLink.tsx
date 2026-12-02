import type { MouseEvent } from 'react'
import { isOpenableLinkUrl } from '@shared/links'
import { getApi } from '../lib/api'

/**
 * Lien issu d'un contenu Markdown : ouvert dans le navigateur système via le process `main`
 * (jamais de navigation dans la fenêtre de l'application). Hors HTTPS, rendu en texte simple.
 */
export function ContentLink({ href, label }: { href: string; label: string }) {
  if (!isOpenableLinkUrl(href)) {
    return <span title={href}>{label}</span>
  }
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    event.stopPropagation()
    void getApi().app.openExternal(href)
  }
  return (
    <a
      href={href}
      title={href}
      rel="noopener noreferrer"
      onClick={open}
      onAuxClick={open}
      className="break-all text-teal underline underline-offset-2 hover:opacity-80"
    >
      {label}
    </a>
  )
}
