import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  ApiKeyHelperError,
  extractClaudeHelper,
  readClaudeHelper,
  runApiKeyHelper,
} from './api-key-helper'
import { AiConfigStore } from './config-store'
import type { SecureStorage } from '../vault/secure-storage'

describe('apiKeyHelper', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'task-ai-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('lit apiKeyHelper et l’URL de base dans un settings.json Claude sans rien exécuter', async () => {
    const file = join(dir, 'settings.json')
    await writeFile(
      file,
      JSON.stringify({
        apiKeyHelper: "  & 'C:\\outils\\get-key.ps1'  ",
        env: { ANTHROPIC_BASE_URL: 'https://gateway.example.com' },
      }),
    )
    expect(await readClaudeHelper(file)).toEqual({
      found: true,
      command: "& 'C:\\outils\\get-key.ps1'",
      baseUrl: 'https://gateway.example.com',
    })
    expect(await readClaudeHelper(join(dir, 'absent.json'))).toEqual({
      found: false,
      command: '',
      baseUrl: '',
    })
    expect(extractClaudeHelper('{"autre":1}')).toBeNull()
    expect(extractClaudeHelper('pas du json')).toBeNull()
  })

  it.skipIf(process.platform !== 'win32')(
    'exécute la commande dans PowerShell, borne la durée et rejette sortie vide ou échec',
    async () => {
      // Le premier lancement de powershell.exe peut dépasser 10 s sur un runner CI Windows
      // (démarrage à froid, analyse antivirus) : les cas qui doivent aboutir reçoivent un délai
      // large, le bornage de la durée est vérifié à part avec un délai court.
      const generous = { timeoutMs: 45_000 }
      await expect(runApiKeyHelper("Write-Output 'cle-de-test'", generous)).resolves.toBe(
        'cle-de-test',
      )
      await expect(runApiKeyHelper('exit 3', generous)).rejects.toMatchObject({ kind: 'failed' })
      await expect(runApiKeyHelper('$null', generous)).rejects.toMatchObject({
        kind: 'empty-output',
      })
      await expect(
        runApiKeyHelper('Start-Sleep -Seconds 10', { timeoutMs: 500 }),
      ).rejects.toMatchObject({
        kind: 'timeout',
      })
      await expect(runApiKeyHelper('   ')).rejects.toBeInstanceOf(ApiKeyHelperError)
    },
    120_000,
  )
})

describe('AiConfigStore', () => {
  let dir: string
  const secure: SecureStorage & { available: boolean } = {
    available: true,
    isAvailable() {
      return this.available
    },
    backend: () => 'dpapi',
    encrypt: (plain) => Buffer.from(`enc:${plain}`, 'utf8'),
    decrypt: (blob) => blob.toString('utf8').replace(/^enc:/, ''),
  }

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'task-ai-cfg-'))
    secure.available = true
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('chiffre le token, ne l’expose jamais et persiste la configuration', async () => {
    const file = join(dir, 'ai-config.json')
    const store = await AiConfigStore.open(file, secure)
    expect(store.view()).toMatchObject({ enabled: false, ready: false, tokenConfigured: false })

    const outcome = await store.update({
      enabled: true,
      token: 'sk-ant-secret-123456789',
      model: 'm1',
    })
    expect(outcome.ok).toBe(true)
    const view = store.view()
    expect(view).toMatchObject({ enabled: true, ready: true, tokenConfigured: true, model: 'm1' })
    expect(JSON.stringify(view)).not.toContain('secret-123456789')

    const onDisk = await import('node:fs/promises').then((fs) => fs.readFile(file, 'utf8'))
    expect(onDisk).not.toContain('secret-123456789')
    expect(store.secrets().token).toBe('sk-ant-secret-123456789')

    const reopened = await AiConfigStore.open(file, secure)
    expect(reopened.view().ready).toBe(true)
    expect(reopened.secrets().token).toBe('sk-ant-secret-123456789')

    await reopened.update({ token: '' })
    expect(reopened.view()).toMatchObject({ tokenConfigured: false, ready: false })
  })

  it('refuse une URL non sécurisée et un secret sans chiffrement système', async () => {
    const store = await AiConfigStore.open(join(dir, 'ai-config.json'), secure)
    expect(await store.update({ baseUrl: 'http://api.example.com' })).toEqual({
      ok: false,
      reason: 'invalid-url',
    })
    secure.available = false
    expect(await store.update({ token: 'abc' })).toEqual({
      ok: false,
      reason: 'secure-storage-unavailable',
    })
  })

  it('prête pour le mode apiKeyHelper dès qu’une commande est enregistrée', async () => {
    const store = await AiConfigStore.open(join(dir, 'ai-config.json'), secure)
    await store.update({ enabled: true, authMode: 'helper', helperCommand: "Write-Output 'k'" })
    expect(store.view()).toMatchObject({
      ready: true,
      provider: 'anthropic',
      authMode: 'helper',
      helperCommand: "Write-Output 'k'",
    })

    await store.update({
      provider: 'google',
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-2.5-flash',
    })
    expect(store.view()).toMatchObject({
      provider: 'google',
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-2.5-flash',
    })
  })
})
