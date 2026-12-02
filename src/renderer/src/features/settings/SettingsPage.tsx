import { AlertTriangle, Database, Download, FileCode2, ShieldCheck } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { AppInfo, TeamsSharingState, VaultStatus } from '@shared/ipc'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { Switch } from '../../components/ui/Switch'
import { useT } from '../../i18n'
import { getApi } from '../../lib/api'
import { useSettingsStore } from '../../stores/settings'
import { AiSettingsCard } from './AiSettingsCard'
import { ThemePicker } from './ThemePicker'

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="text-fg">{children}</dd>
    </>
  )
}

export default function SettingsPage() {
  const t = useT()
  const settings = useSettingsStore((state) => state.settings)
  const update = useSettingsStore((state) => state.update)
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [vault, setVault] = useState<VaultStatus | null>(null)
  const [vaultMessage, setVaultMessage] = useState<string | null>(null)
  const [teamsStatus, setTeamsStatus] = useState<TeamsSharingState | null>(null)

  useEffect(() => {
    let active = true
    const api = getApi()
    void Promise.all([api.app.getInfo(), api.vault.getStatus()])
      .then(([appInfo, vaultStatus]) => {
        if (!active) return
        setInfo(appInfo)
        setVault(vaultStatus)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!settings.taskReminders) return
    let active = true
    void getApi()
      .reminders.getTeamsSharingStatus()
      .then((status) => {
        if (active) setTeamsStatus(status)
      })
      .catch(() => {
        if (active) setTeamsStatus('unknown')
      })
    return () => {
      active = false
    }
  }, [settings.taskReminders])

  const runVaultAction = async (
    action: () => Promise<{ ok: true; filePath: string } | { ok: false; reason: string }>,
  ) => {
    setVaultMessage(null)
    const outcome = await action()
    if (outcome.ok) setVaultMessage(t.settings.vault.actionOk(outcome.filePath))
    else if (outcome.reason === 'cancelled') setVaultMessage(t.settings.vault.actionCancelled)
    else setVaultMessage(t.settings.vault.actionError)
  }

  return (
    <>
      <PageHeader title={t.settings.title} />
      <div className="grid max-w-4xl gap-4">
        <Card
          accent
          title={t.settings.appearance.title}
          subtitle={t.settings.appearance.description}
        >
          <ThemePicker value={settings.theme} onChange={(theme) => void update({ theme })} />
        </Card>

        <Card
          title={t.settings.vault.title}
          subtitle={t.settings.vault.description}
          actions={
            <Badge tone={vault?.state === 'ready' ? 'accent' : 'neutral'}>
              <ShieldCheck size={12} aria-hidden />
              {vault?.state === 'ready'
                ? t.settings.vault.statusReady
                : t.settings.vault.statusError}
            </Badge>
          }
        >
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void runVaultAction(() => getApi().vault.backupDatabase())}>
              <Database size={14} aria-hidden />
              {t.settings.vault.backupDb}
            </Button>
            <Button onClick={() => void runVaultAction(() => getApi().vault.exportJson())}>
              <FileCode2 size={14} aria-hidden />
              {t.settings.vault.exportJson}
            </Button>
            <Button onClick={() => void runVaultAction(() => getApi().vault.exportMarkdown())}>
              <Download size={14} aria-hidden />
              {t.settings.vault.exportMarkdown}
            </Button>
          </div>
          {vaultMessage ? <p className="mt-3 text-xs text-fg-2">{vaultMessage}</p> : null}
        </Card>

        <Card title={t.settings.privacy.title}>
          <Switch
            checked={settings.contentProtection}
            onChange={(contentProtection) => void update({ contentProtection })}
            label={t.settings.privacy.contentProtection}
            description={t.settings.privacy.contentProtectionHint}
          />
        </Card>

        <Card title={t.settings.privacy.aiImageAnalysisTitle}>
          <Switch
            checked={settings.aiImageAnalysis}
            onChange={(aiImageAnalysis) => void update({ aiImageAnalysis })}
            label={t.settings.privacy.aiImageAnalysis}
            description={t.settings.privacy.aiImageAnalysisHint}
          />
        </Card>

        <Card title={t.settings.privacy.taskRemindersTitle}>
          <Switch
            checked={settings.taskReminders}
            onChange={(taskReminders) => void update({ taskReminders })}
            label={t.settings.privacy.taskReminders}
            description={t.settings.privacy.taskRemindersHint}
          />
          {settings.taskReminders && teamsStatus === 'unknown' ? (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{t.settings.privacy.taskRemindersTeamsUnknownWarning}</span>
            </div>
          ) : null}
        </Card>

        <AiSettingsCard />

        <Card title={t.settings.about.title} subtitle={t.settings.about.description}>
          <dl className="grid gap-x-6 gap-y-2.5 text-sm sm:grid-cols-[160px_1fr]">
            <InfoRow label={t.settings.about.version}>{info ? info.version : '—'}</InfoRow>
            <InfoRow label={t.settings.about.runtime}>
              {info
                ? `Electron ${info.electron} · Chromium ${info.chrome} · Node.js ${info.node} · ${info.platform}/${info.arch}`
                : '—'}
            </InfoRow>
          </dl>
        </Card>
      </div>
    </>
  )
}
