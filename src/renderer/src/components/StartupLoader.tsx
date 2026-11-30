import { cx } from '../lib/cx'
import { LogoMark, Wordmark } from './Logo'

/**
 * Écran d'attente animé affiché au démarrage ou pendant le chargement initial d'une vue.
 */
export function StartupLoader({
  fullscreen = false,
  label = 'Chargement…',
}: {
  fullscreen?: boolean
  label?: string
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cx(
        'flex flex-col items-center justify-center gap-4 select-none',
        fullscreen ? 'min-h-screen bg-bg text-fg' : 'min-h-[320px] flex-1 py-12',
      )}
    >
      <div className="tk-loader-logo">
        <LogoMark size={44} />
      </div>
      <Wordmark className="text-2xl" />
      <div className="tk-loader-bar h-1 w-36 rounded-full" aria-hidden />
      <p className="text-xs font-medium text-muted">{label}</p>
    </div>
  )
}
