import { useState } from 'react'
import {
  AI_AUTH_MODES,
  AI_PROVIDERS,
  AI_PROVIDER_DEFAULTS,
  type AiAuthMode,
  type AiConfigView,
  type AiHelperSource,
  type AiProvider,
  type DetectedClaudeHelper,
} from '@shared/ai/model'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Switch } from '../../components/ui/Switch'
import { useT } from '../../i18n'
import { getApi } from '../../lib/api'
import { notifyAiConfigChanged, useAiConfig } from '../../lib/ai'
import { useSettingsStore } from '../../stores/settings'

export function AiSettingsCard() {
  const t = useT()
  const config = useAiConfig()
  return (
    <Card title={t.settings.ai.title} subtitle={t.settings.ai.description}>
      {config ? (
        <AiSettingsForm config={config} />
      ) : (
        <p className="text-sm text-muted">Chargement…</p>
      )}
    </Card>
  )
}

const PROVIDER_LABELS: Record<AiProvider, string> = {
  anthropic: 'Anthropic (Claude)',
  google: 'Google (Gemini)',
}

const AUTH_LABELS: Record<AiAuthMode, string> = {
  token: 'Token / clé API',
  helper: 'apiKeyHelper PowerShell',
}

function AiSettingsForm({ config }: { config: AiConfigView }) {
  const t = useT()
  const imagesEnabled = useSettingsStore((state) => state.settings.aiImageAnalysis)
  const [enabled, setEnabled] = useState(config.enabled)
  const [provider, setProvider] = useState<AiProvider>(config.provider)
  const [baseUrl, setBaseUrl] = useState(config.baseUrl)
  const [model, setModel] = useState(config.model)
  const [authMode, setAuthMode] = useState<AiAuthMode>(config.authMode)
  const [token, setToken] = useState('')
  const [helperCommand, setHelperCommand] = useState(config.helperCommand)
  const [helperSource, setHelperSource] = useState<AiHelperSource>(config.helperSource)
  const [detected, setDetected] = useState<DetectedClaudeHelper | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handleProviderChange = (next: AiProvider) => {
    const prevDefaults = AI_PROVIDER_DEFAULTS[provider]
    const nextDefaults = AI_PROVIDER_DEFAULTS[next]
    setProvider(next)
    if (!baseUrl.trim() || baseUrl.trim() === prevDefaults.baseUrl) {
      setBaseUrl(nextDefaults.baseUrl)
    }
    if (!model.trim() || model.trim() === prevDefaults.model) {
      setModel(nextDefaults.model)
    }
  }

  const save = async (patchExtra: { token?: string } = {}): Promise<boolean> => {
    setMessage(null)
    const outcome = await getApi().ai.updateConfig({
      enabled,
      provider,
      baseUrl,
      model,
      authMode,
      helperCommand,
      helperSource,
      ...(token.trim() ? { token } : {}),
      ...patchExtra,
    })
    if (!outcome.ok) {
      setMessage(
        outcome.reason === 'invalid-url'
          ? 'URL invalide : HTTPS requis (HTTP toléré uniquement vers localhost).'
          : 'Chiffrement système indisponible : impossible d’enregistrer un secret.',
      )
      return false
    }
    setToken('')
    notifyAiConfigChanged()
    setMessage('Configuration enregistrée.')
    return true
  }

  const detect = async () => {
    setMessage(null)
    const result = await getApi().ai.detectClaudeHelper()
    setDetected(result)
    if (!result.found) setMessage('Aucun apiKeyHelper trouvé dans ~/.claude/settings.json.')
  }

  const useDetected = () => {
    if (!detected?.found) return
    setHelperCommand(detected.command)
    setHelperSource('claude-settings')
    if (detected.baseUrl) setBaseUrl(detected.baseUrl)
    setAuthMode('helper')
    setDetected(null)
    setMessage('Commande importée : enregistre pour l’activer.')
  }

  const test = async () => {
    setBusy(true)
    setMessage(null)
    try {
      if (!(await save())) return
      const outcome = await getApi().ai.testConnection()
      if (outcome.ok) {
        setMessage('Connexion réussie.')
      } else {
        const base = t.ai.errors[outcome.reason]
        setMessage(outcome.detail ? `${base} (${outcome.detail})` : base)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <p className="rounded-lg border border-border bg-surface-2 p-3 text-xs text-fg-2">
        {t.ai.transmitted(imagesEnabled)}
      </p>

      <Switch
        checked={enabled}
        onChange={setEnabled}
        label="Autoriser l’analyse par l’IA"
        description="Désactivé par défaut : aucune donnée n’est envoyée tant que cette option est inactive."
      />

      <div className="grid gap-2">
        <span className="text-xs font-medium text-fg-2">Fournisseur IA</span>
        <SegmentedControl
          ariaLabel="Fournisseur IA"
          value={provider}
          onChange={handleProviderChange}
          options={AI_PROVIDERS.map((p) => ({ value: p, label: PROVIDER_LABELS[p] }))}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-xs font-medium text-fg-2">
          URL de base de l’API
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            className="h-9 rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
          />
        </label>
        <label className="grid gap-1 text-xs font-medium text-fg-2">
          Modèle
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="h-9 rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
          />
        </label>
      </div>

      <div className="grid gap-2">
        <span className="text-xs font-medium text-fg-2">Authentification</span>
        <SegmentedControl
          ariaLabel="Mode d’authentification IA"
          value={authMode}
          onChange={setAuthMode}
          options={AI_AUTH_MODES.map((mode) => ({ value: mode, label: AUTH_LABELS[mode] }))}
        />
      </div>

      {authMode === 'token' ? (
        <label className="grid gap-1 text-xs font-medium text-fg-2">
          Token / clé API
          <input
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={
              config.tokenConfigured
                ? '•••••• enregistré (saisir pour remplacer)'
                : provider === 'google'
                  ? 'AIza…'
                  : 'sk-ant-…'
            }
            className="h-9 rounded-md border border-border-strong bg-surface-2 px-3 text-sm text-fg"
          />
          <span className="text-[11px] font-normal text-muted">
            Chiffré par Windows (DPAPI) ; jamais affiché ni renvoyé à l’interface après
            enregistrement.
          </span>
          {config.tokenConfigured ? (
            <span>
              <Button variant="ghost" onClick={() => void save({ token: '' })}>
                Effacer le token enregistré
              </Button>
            </span>
          ) : null}
        </label>
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void detect()}>Importer depuis ~/.claude/settings.json</Button>
            <span className="text-[11px] text-muted">
              Lecture seule : rien n’est exécuté avant ton enregistrement.
            </span>
          </div>
          {detected?.found ? (
            <div className="rounded-lg border border-border bg-surface-2 p-3">
              <p className="mb-1 text-xs font-medium text-fg-2">Commande détectée</p>
              <pre className="mb-2 whitespace-pre-wrap text-xs text-fg">{detected.command}</pre>
              {detected.baseUrl ? (
                <p className="mb-2 text-xs text-muted">URL de base détectée : {detected.baseUrl}</p>
              ) : null}
              <Button variant="primary" onClick={useDetected}>
                Utiliser cette commande
              </Button>
            </div>
          ) : null}
          <label className="grid gap-1 text-xs font-medium text-fg-2">
            Commande PowerShell{' '}
            {helperSource === 'claude-settings' ? '(importée)' : '(personnalisée)'}
            <textarea
              rows={2}
              value={helperCommand}
              onChange={(e) => {
                setHelperCommand(e.target.value)
                setHelperSource('custom')
              }}
              placeholder="Ex. & 'C:\outils\get-claude-key.ps1'"
              className="rounded-md border border-border-strong bg-surface-2 px-3 py-2 font-mono text-xs text-fg"
            />
            <span className="text-[11px] font-normal text-muted">
              Exécutée par Task uniquement (PowerShell, sans profil, 10 s max). La clé produite
              n’est ni stockée ni journalisée.
            </span>
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary">
          Enregistrer
        </Button>
        <Button disabled={busy} onClick={() => void test()}>
          Enregistrer et tester la connexion
        </Button>
        {message ? (
          <span role="status" className="text-xs text-fg-2">
            {message}
          </span>
        ) : null}
      </div>
    </form>
  )
}
