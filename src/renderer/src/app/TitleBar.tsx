import { Moon, Search, Sun, SunMoon } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { ThemePreference } from '@shared/settings'
import { LogoMark, Wordmark } from '../components/Logo'
import { Button } from '../components/ui/Button'
import { useT } from '../i18n'
import { getApi } from '../lib/api'
import { useSettingsStore } from '../stores/settings'

const CommandPaletteDialog = lazy(() => import('./CommandPaletteDialog'))

const NEXT_THEME: Record<ThemePreference, ThemePreference> = {
  system: 'light',
  light: 'dark',
  dark: 'system',
}
const THEME_ICON = { system: SunMoon, light: Sun, dark: Moon } as const

/** Barre de titre intégrée (zone de déplacement), façon éditeur de code. */
export function TitleBar() {
  const t = useT()
  const theme = useSettingsStore((state) => state.settings.theme)
  const update = useSettingsStore((state) => state.update)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const ThemeIcon = THEME_ICON[theme]
  const shortcut = getApi().platform === 'darwin' ? '⌘K' : 'Ctrl K'

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <>
      <header className="tk-titlebar flex shrink-0 items-center gap-4 border-b border-border bg-titlebar pl-3">
        <div className="flex items-center gap-2">
          <LogoMark size={22} />
          <Wordmark className="pt-0.5 text-[22px]" />
        </div>

        <div className="flex min-w-0 flex-1 justify-center">
          <button
            type="button"
            title={t.titleBar.searchSoon}
            onClick={() => setPaletteOpen(true)}
            className="tk-no-drag flex h-7 w-full max-w-md items-center gap-2 rounded-md border border-border bg-surface-2 px-2.5 text-xs text-muted transition-colors hover:border-border-strong hover:text-fg"
          >
            <Search size={14} aria-hidden className="text-muted" />
            <span className="flex-1 text-left">{t.titleBar.search}</span>
            <kbd className="rounded border border-border px-1.5 font-sans text-[10px] text-muted">
              {shortcut}
            </kbd>
          </button>
        </div>

        <div className="tk-no-drag flex items-center gap-0.5 pr-2">
          <Button
            variant="ghost"
            iconOnly
            aria-label={t.titleBar.theme(t.theme[theme])}
            title={t.titleBar.theme(t.theme[theme])}
            onClick={() => void update({ theme: NEXT_THEME[theme] })}
            className="h-7 w-7"
          >
            <ThemeIcon size={16} aria-hidden />
          </Button>
        </div>
      </header>
      <Suspense fallback={null}>
        <CommandPaletteDialog open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      </Suspense>
    </>
  )
}
