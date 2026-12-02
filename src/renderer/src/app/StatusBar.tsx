import { ArrowUpCircle, RefreshCw, ScrollText, ShieldCheck, Sparkles } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import type { AppInfo, UpdateCheckResult, VaultStatus } from '@shared/ipc'
import { useT } from '../i18n'
import { getApi } from '../lib/api'
import { useAiConfig } from '../lib/ai'
import { useWorkspaceQuery } from '../lib/workspace'
import { formatTokens, formatUsd } from '../lib/format-usage'

const LogViewerDialog = lazy(() => import('./LogViewerDialog'))
const AiUsageDialog = lazy(() =>
  import('./AiUsageDialog').then((module) => ({ default: module.AiUsageDialog })),
)

/** Barre d'état façon éditeur de code, sur le dégradé d'action (contraste validé ≥ 5:1). */
export function StatusBar() {
  const t = useT()
  const [vault, setVault] = useState<VaultStatus | null>(null)
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [update, setUpdate] = useState<UpdateCheckResult | null>(null)
  const [checkingManual, setCheckingManual] = useState(false)
  const [manualFeedback, setManualFeedback] = useState<string | null>(null)
  const [logsOpen, setLogsOpen] = useState(false)
  const [usageOpen, setUsageOpen] = useState(false)
  const aiConfig = useAiConfig()
  const usageQuery = useWorkspaceQuery('aiUsageSummary', {}, { refetchInterval: 20_000 })
  const usageMonth = usageQuery.data?.month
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
  // Version du package.json, identique en lancement de développement et en build packagé.
  const versionLabel = appInfo ? `v${appInfo.version}` : ''
  const isChecking = checkingManual || update?.status === 'checking'

  const handleCheckUpdates = async () => {
    if (isChecking) return
    setCheckingManual(true)
    setManualFeedback(null)
    try {
      const result = await getApi().app.checkForUpdates({ force: true })
      setUpdate(result)
      if (result.status === 'up-to-date') {
        setManualFeedback('À jour')
        setTimeout(() => setManualFeedback(null), 3_000)
      } else if (result.status === 'dev') {
        setManualFeedback('Mode dev')
        setTimeout(() => setManualFeedback(null), 2_500)
      }
    } catch {
      setManualFeedback('Erreur')
      setTimeout(() => setManualFeedback(null), 3_000)
    } finally {
      setCheckingManual(false)
    }
  }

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
            onClick={() => void getApi().app.downloadUpdate()}
            title={`Télécharger et installer la version ${update.tag}`}
            className="inline-flex items-center gap-1 rounded bg-black/20 px-1.5 py-0.5 hover:bg-black/30"
          >
            <ArrowUpCircle size={12} aria-hidden />
            <span>Mettre à jour {update.tag}</span>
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
          <button
            type="button"
            onClick={() => setUsageOpen(true)}
            title={
              usageMonth
                ? `Consommation IA ce mois : ${usageMonth.calls} appel(s), ${formatTokens(usageMonth.inputTokens + usageMonth.outputTokens)} tokens (entrée + sortie), coût estimé ${formatUsd(usageMonth.costUsd)}. Cliquer pour le détail.`
                : 'Consommation IA : cliquer pour le détail'
            }
            className="rounded px-1.5 py-0.5 tk-tabular hover:bg-black/15"
          >
            {usageMonth
              ? `${formatTokens(usageMonth.inputTokens + usageMonth.outputTokens)} tokens · ${formatUsd(usageMonth.costUsd)} ce mois`
              : 'Consommation IA'}
          </button>
          <span aria-hidden>·</span>
          <button
            type="button"
            onClick={() => void handleCheckUpdates()}
            disabled={isChecking}
            title={
              update?.status === 'error'
                ? `Erreur : ${update.message} — Cliquer pour réessayer`
                : 'Vérifier les mises à jour'
            }
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-black/15 disabled:opacity-70"
          >
            <RefreshCw size={11} aria-hidden className={isChecking ? 'animate-spin' : ''} />
            <span>{manualFeedback ?? versionLabel}</span>
          </button>
        </span>
      </footer>
      <Suspense fallback={null}>
        <LogViewerDialog open={logsOpen} onClose={() => setLogsOpen(false)} />
        <AiUsageDialog open={usageOpen} onClose={() => setUsageOpen(false)} />
      </Suspense>
    </>
  )
}
