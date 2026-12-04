import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { cx } from '../../lib/cx'
import { Button } from './Button'

interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  /** `wide` : contenu dense (diff, comparaison côte à côte). */
  size?: 'default' | 'wide'
  children: ReactNode
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  size = 'default',
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  // Le clic n'est un « clic sur le fond » que s'il y a aussi commencé : une sélection de texte
  // relâchée hors du cadre produit un clic dont la cible est le `<dialog>` lui-même.
  const pressStartedOnBackdrop = useRef(false)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])

  if (!open) return null

  return (
    <dialog
      ref={ref}
      aria-labelledby="tk-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onMouseDown={(event) => {
        pressStartedOnBackdrop.current = event.target === ref.current
      }}
      onClick={(event) => {
        const startedOnBackdrop = pressStartedOnBackdrop.current
        pressStartedOnBackdrop.current = false
        if (startedOnBackdrop && event.target === ref.current) onClose()
      }}
      className={cx(
        'tk-card tk-card--accent m-auto w-full p-0 text-fg backdrop:bg-black/55',
        size === 'wide' ? 'max-w-4xl' : 'max-w-xl',
      )}
    >
      <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2 id="tk-dialog-title" className="text-base font-semibold text-fg">
            {title}
          </h2>
          {subtitle ? <p className="mt-0.5 text-xs text-muted">{subtitle}</p> : null}
        </div>
        <Button variant="ghost" iconOnly aria-label="Fermer" onClick={onClose}>
          <X size={16} aria-hidden />
        </Button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  )
}
