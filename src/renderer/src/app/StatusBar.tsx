import { ArrowUpCircle, ScrollText, ShieldCheck, Sparkles } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { AppInfo, UpdateCheckResult, VaultStatus } from '@shared/ipc'
import { useT } from '../i18n'
import { getApi } from '../lib/api'
import { useAiConfig } from '../lib/ai'

const LogViewerDialog = lazy(() => import('./LogViewerDialog'))

/** Barre d'état façon éditeur de code, sur le dégradé d'action (contraste validé ≥ 5:1). */
export function StatusBar() {
  const t = useT()
  const [vault, setVault] = useState<VaultStatus | null>(null)
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [update, setUpdate] = useState<UpdateCheckResult | null>(null)
  const [logsOpen, setLogsOpen] = useState(false)
  const aiConfig = useAiConfig()
  const aiLabel = aiConfig?.ready
    ? t.ai.status.ready
    : aiConfig?.enabled
      ? t.ai.status.pending
      : t.ai.status.off

  useEffect(() => {
    let active = true
    const api = getApi()
    api.vault
      .getStatus()
      .then((status) => {
        if (active) setVault(status)
      })
      .catch(() => undefined)
    api.app
      .getInfo()
      .then((info) => {
        if (active) setAppInfo(info)
      })
      .catch(() => undefined)
    api.app
      .checkForUpdates()
      .then((result) => {
        if (active) setUpdate(result)
      })
      .catch(() => undefined)
    const unsubscribe = api.app.onUpdateStatus((status) => {
      if (active) setUpdate(status)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const securityLabel =
    vault?.state === 'ready' && vault.encrypted ? t.app.encryptedSession : t.app.localData
  const versionLabel = appInfo?.packaged ? `v${appInfo.version}` : t.app.devVersion

  return (
    <>
      <footer className="flex h-6 shrink-0 items-center gap-4 bg-[image:var(--tk-gradient-action)] px-3 text-[11px] font-semibold text-[color:var(--tk-on-action)]">
        <span className="flex items-center gap-1.5">
          <ShieldCheck size={13} aria-hidden />
          {securityLabel}
        </span>
        {update?.status === 'downloading' ? (
          <span className="inline-flex items-center gap-1 rounded bg-black/15 px-1.5 py-0.5">
            <ArrowUpCircle size={12} aria-hidden />
            <span>
              Téléchargement {update.tag} ({update.percent} %)
            </span>
          </span>
        ) : null}
        {update?.status === 'downloaded' ? (
          <button
            type="button"
            onClick={() => void getApi().app.installUpdate()}
            title={`Redémarrer et installer la version ${update.tag}`}
            className="inline-flex items-center gap-1 rounded bg-black/25 px-1.5 py-0.5 hover:bg-black/35"
          >
            <ArrowUpCircle size={12} aria-hidden />
            <span>Redémarrer pour {update.tag}</span>
          </button>
        ) : null}
        {update?.status === 'available' ? (
          <button
            type="button"
            onClick={() => void getApi().app.openExternal(update.assetUrl ?? update.releaseUrl)}
            title={`Télécharger la version ${update.tag}`}
            className="inline-flex items-center gap-1 rounded bg-black/20 px-1.5 py-0.5 hover:bg-black/30"
          >
            <ArrowUpCircle size={12} aria-hidden />
            <span>Mise à jour {update.tag}</span>
          </button>
        ) : null}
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
          <span>{versionLabel}</span>
        </span>
      </footer>
      <Suspense fallback={null}>
        <LogViewerDialog open={logsOpen} onClose={() => setLogsOpen(false)} />
      </Suspense>
    </>
  )
}
