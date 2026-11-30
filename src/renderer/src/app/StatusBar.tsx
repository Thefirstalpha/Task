import { ScrollText, ShieldCheck, Sparkles } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { VaultStatus } from '@shared/ipc'
import { useT } from '../i18n'
import { getApi } from '../lib/api'
import { useAiConfig } from '../lib/ai'

const LogViewerDialog = lazy(() => import('./LogViewerDialog'))

/** Barre d'état façon éditeur de code, sur le dégradé d'action (contraste validé ≥ 5:1). */
export function StatusBar() {
  const t = useT()
  const [vault, setVault] = useState<VaultStatus | null>(null)
  const [logsOpen, setLogsOpen] = useState(false)
  const aiConfig = useAiConfig()
  const aiLabel = aiConfig?.ready
    ? t.ai.status.ready
    : aiConfig?.enabled
      ? t.ai.status.pending
      : t.ai.status.off

  useEffect(() => {
    let active = true
    getApi()
      .vault.getStatus()
      .then((status) => {
        if (active) setVault(status)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const securityLabel =
    vault?.state === 'ready' && vault.encrypted ? t.app.encryptedSession : t.app.localData

  return (
    <>
      <footer className="flex h-6 shrink-0 items-center gap-4 bg-[image:var(--tk-gradient-action)] px-3 text-[11px] font-semibold text-[color:var(--tk-on-action)]">
        <span className="flex items-center gap-1.5">
          <ShieldCheck size={13} aria-hidden />
          {securityLabel}
        </span>
        <button
          type="button"
          onClick={() => setLogsOpen(true)}
          className="ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-black/15"
        >
          <ScrollText size={12} aria-hidden />
          <span>Journaux</span>
        </button>
        <span className="flex items-center gap-1.5">
          <Sparkles size={12} aria-hidden />
          <span>{aiLabel}</span>
          <span aria-hidden>·</span>
          {t.app.ready}
        </span>
      </footer>
      <Suspense fallback={null}>
        <LogViewerDialog open={logsOpen} onClose={() => setLogsOpen(false)} />
      </Suspense>
    </>
  )
}
