import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { expect, test } from './fixtures'

/**
 * Tests de bout en bout sur la build de production (`npm run build` au préalable) :
 * protocole app://task/, CSP réelle, preload sandboxé, base SQLCipher DPAPI, M1 + M2.
 */

test('démarre sur le cockpit, servi par le protocole privé app://task/', async ({ launch }) => {
  const { page } = await launch()
  await expect(page).toHaveTitle('Task')
  expect(page.url()).toMatch(/^app:\/\/task\/index\.html/)
  await expect(page.getByRole('heading', { level: 1, name: /cockpit du jour/i })).toBeVisible()
})

test('le renderer est isolé : ni Node.js, ni require, seulement window.task', async ({
  launch,
}) => {
  const { page } = await launch()
  const exposure = await page.evaluate(() => ({
    require: typeof (globalThis as Record<string, unknown>).require,
    process: typeof (globalThis as Record<string, unknown>).process,
    task: typeof window.task,
    apiKeys: Object.keys(window.task).sort(),
    settingsFrozen: Object.isFrozen(window.task.settings),
    appFrozen: Object.isFrozen(window.task.app),
    vaultFrozen: Object.isFrozen(window.task.vault),
    ingestionFrozen: Object.isFrozen(window.task.ingestion),
    workspaceFrozen: Object.isFrozen(window.task.workspace),
    workspaceKinds: [...new Set(Object.values(window.task.workspace).map((value) => typeof value))],
  }))
  expect(exposure).toEqual({
    require: 'undefined',
    process: 'undefined',
    task: 'object',
    apiKeys: ['ai', 'app', 'ingestion', 'platform', 'reminders', 'settings', 'vault', 'workspace'],
    settingsFrozen: true,
    appFrozen: true,
    vaultFrozen: true,
    ingestionFrozen: true,
    workspaceFrozen: true,
    workspaceKinds: ['function'],
  })
})

test('la CSP bloque les scripts injectés et le réseau depuis le renderer', async ({ launch }) => {
  const { page } = await launch()
  const result = await page.evaluate(async () => {
    const script = document.createElement('script')
    script.textContent = 'window.__injected = true'
    document.head.append(script)
    let network = 'allowed'
    try {
      await fetch('https://example.com/')
    } catch {
      network = 'blocked'
    }
    const response = await fetch('app://task/index.html')
    return {
      injected: (window as unknown as Record<string, unknown>).__injected === true,
      network,
      csp: response.headers.get('content-security-policy') ?? '',
    }
  })
  expect(result.injected).toBe(false)
  expect(result.network).toBe('blocked')
  expect(result.csp).toContain("default-src 'none'")
  expect(result.csp).toContain("script-src 'self'")
})

test('le process main rejette une mise à jour de préférences invalide', async ({ launch }) => {
  const { page } = await launch()
  const outcome = await page.evaluate(async () => {
    try {
      // @ts-expect-error — valeur volontairement hors contrat.
      await window.task.settings.update({ theme: 'neon', admin: true })
      return 'accepted'
    } catch (error) {
      return String(error)
    }
  })
  expect(outcome).toContain('INVALID_INPUT')
})

test('le thème choisi est appliqué immédiatement et conservé au redémarrage', async ({
  launch,
}) => {
  const first = await launch()
  await first.page.getByRole('link', { name: 'Paramètres', exact: true }).click()
  await first.page.getByRole('button', { name: 'Sombre', exact: true }).click()
  await expect(first.page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await first.page.getByRole('button', { name: 'Clair', exact: true }).click()
  await expect(first.page.locator('html')).toHaveAttribute('data-theme', 'light')
  await first.app.close()

  const second = await launch()
  await expect(second.page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('la taille de la fenêtre est mémorisée entre deux lancements', async ({ launch }) => {
  const first = await launch()
  await first.app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setBounds({ width: 995, height: 665 })
  })
  await first.app.close()

  const second = await launch()
  const size = await second.app.evaluate(({ BrowserWindow }) => {
    const bounds = BrowserWindow.getAllWindows()[0]?.getNormalBounds()
    return { width: bounds?.width, height: bounds?.height }
  })
  expect(size).toEqual({ width: 995, height: 665 })
})

test('une erreur de l’interface est consignée, expurgée, dans le journal local', async ({
  launch,
  userDataDir,
}) => {
  const { page } = await launch()
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('échec simulé sk-ant-secret1234567890abcd')
    })
  })
  const logFile = join(userDataDir, 'logs', 'task.log')
  await expect
    .poll(() => (existsSync(logFile) ? readFileSync(logFile, 'utf8') : ''))
    .toContain('Erreur de l’interface (window)')
  const log = readFileSync(logFile, 'utf8')
  expect(log).toContain('échec simulé [clé-api]')
  expect(log).not.toContain('sk-ant-secret1234567890abcd')
})

test('aucune nouvelle fenêtre ne peut être ouverte vers un site non autorisé', async ({
  launch,
}) => {
  const { app, page } = await launch()
  await page.evaluate(() => {
    window.open('https://example.com/phishing', '_blank')
  })
  await page.waitForTimeout(300)
  expect(app.windows()).toHaveLength(1)
})

test('M1 + M2 : base SQLCipher chiffrée, projets, transverse, notes Riche/MD et historique unifié persistent', async ({
  launch,
  userDataDir,
}) => {
  const first = await launch()
  const page = first.page

  // 1. Créer un axe transverse et une tâche autonome sans projet
  await page.getByRole('link', { name: 'Transverse', exact: true }).click()
  await page.getByPlaceholder('Ex. Sécurité, Infra, RH…').fill('Sécurité')
  await page.getByRole('button', { name: 'Nouvel axe' }).click()
  await expect(page.getByText('Vue transversale : Sécurité')).toBeVisible()

  await page.getByPlaceholder('Ex. Répondre au mail de Yannick…').fill('Répondre à Yannick')
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await expect(page.getByText('Répondre à Yannick')).toBeVisible()

  // 2. Créer un projet et consigner un fait daté dans son historique
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Projets', exact: true })
    .click()
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await page.getByLabel('Nom du projet').fill('Migration IAM')
  await page.getByLabel('Code court (optionnel)').fill('IAM')
  await page.getByRole('button', { name: 'Créer le projet' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Migration IAM' })).toBeVisible()
  await page.getByRole('button', { name: 'Consigner un fait' }).click()
  await page.getByLabel('Titre / fait marquant').fill('Validation architecture SSO')
  const factDialog = page.getByRole('dialog')
  await factDialog.getByRole('radio', { name: 'Markdown' }).click()
  await factDialog
    .getByRole('textbox', { name: 'Contenu Markdown' })
    .fill('**Okta** retenu en réunion orale.\n\n- MFA obligatoire')
  await page.getByRole('button', { name: 'Ajouter à l’historique' }).click()
  await expect(page.getByText('Validation architecture SSO')).toBeVisible()
  // Le fait est rendu en Markdown dans l'historique (D04).
  await expect(page.getByText('Okta', { exact: true })).toBeVisible()
  await expect(page.getByText('MFA obligatoire')).toBeVisible()

  // 3. Créer une note de réunion sur ce projet, basculer Markdown <-> Riche et convertir une ligne en tâche
  await page.getByRole('radio', { name: /^Notes \(/ }).click()
  await page.getByRole('button', { name: 'Nouvelle note' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /Notes & réunions/i })).toBeVisible()

  await page.getByRole('radio', { name: 'Markdown' }).click()
  await page
    .getByRole('textbox', { name: 'Contenu Markdown' })
    .fill('## Point IAM\n\n- [ ] Activer MFA admin')
  await page.getByRole('radio', { name: 'Riche' }).click()
  await page.getByRole('button', { name: '→ Tâche' }).click()
  await expect(page.getByText('Tâche ajoutée depuis la note.')).toBeVisible()
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await expect(page.getByText('Note enregistrée.')).toBeVisible()

  // 4. Terminer la tâche dans le projet et vérifier l'historique unifié
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Projets', exact: true })
    .click()
  await page.getByRole('link', { name: /Migration IAM/ }).click()
  await page.getByRole('radio', { name: /^Tâches \(/ }).click()
  await expect(page.getByText('Activer MFA admin')).toBeVisible()
  await page.getByRole('button', { name: 'Marquer comme terminée' }).click()
  await page.getByRole('radio', { name: /^Historique unifié \(/ }).click()

  await expect(page.getByText('Validation architecture SSO')).toBeVisible()
  await expect(page.getByText('Réunion — Migration IAM')).toBeVisible()
  // Le titre apparaît à la fois comme carte de tâche et comme entrée de l'historique : on vérifie la présence.
  await expect(page.getByText('Activer MFA admin', { exact: true }).first()).toBeVisible()

  await first.app.close()

  // 5. Vérifier que la base sur disque est bien chiffrée (aucun texte en clair lisible)
  const dbFile = join(userDataDir, 'vault', 'task.sqlite')
  expect(existsSync(dbFile)).toBe(true)
  const rawDb = readFileSync(dbFile)
  expect(rawDb.includes('Migration IAM')).toBe(false)
  expect(rawDb.includes('Répondre à Yannick')).toBe(false)

  // 6. Redémarrer et vérifier la persistance automatique via DPAPI Windows
  const second = await launch()
  await expect(second.page.getByText('Répondre à Yannick')).toBeVisible()
  await expect(second.page.getByText('Migration IAM')).toBeVisible()
})

test('M3 : tableau Kanban, liste globale, tri et sous-tâches persistent', async ({ launch }) => {
  const first = await launch()
  const page = first.page

  await page.getByRole('link', { name: 'Planification', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Planification' })).toBeVisible()

  await page.getByRole('button', { name: 'Nouvelle tâche' }).click()
  await page.getByLabel('Intitulé').fill('Auditer les accès VPN')
  await page.getByLabel('Priorité').selectOption('urgent')
  await page.getByRole('button', { name: 'Créer la tâche' }).click()
  await expect(page.getByText('Auditer les accès VPN')).toBeVisible()

  // Ajouter une sous-tâche dans le modal et changer le statut vers En cours
  // Exact : évite le bouton « Reporter à demain : Auditer les accès VPN », qui contient le même texte.
  await page.getByRole('button', { name: 'Auditer les accès VPN', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByPlaceholder('Ajouter une sous-tâche…').fill('Exporter liste LDAP')
  await dialog.getByRole('button', { name: 'Ajouter', exact: true }).click()
  await expect(dialog.getByText('Exporter liste LDAP')).toBeVisible()
  await dialog.getByLabel('Statut').selectOption('in_progress')
  await dialog.getByRole('button', { name: 'Enregistrer', exact: true }).click()

  await expect(
    page.getByRole('region', { name: 'Colonne En cours' }).getByText('Auditer les accès VPN'),
  ).toBeVisible()
  await expect(page.getByText('✓ 0/1')).toBeVisible()

  // Basculer sur la vue Liste globale
  await page.getByRole('radio', { name: 'Liste globale' }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await expect(page.getByText('Auditer les accès VPN')).toBeVisible()
  await first.app.close()

  const second = await launch()
  await second.page.getByRole('link', { name: 'Planification', exact: true }).click()
  await expect(
    second.page
      .getByRole('region', { name: 'Colonne En cours' })
      .getByText('Auditer les accès VPN'),
  ).toBeVisible()
})

test('M4 : ingestion .eml avec pièce jointe locale, doublon et découpage manuel multi-sujets', async ({
  launch,
  userDataDir,
}) => {
  const first = await launch()
  const page = first.page

  // Préparer un projet cible
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Projets', exact: true })
    .click()
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await page.getByLabel('Nom du projet').fill('Refonte Portail')
  await page.getByRole('button', { name: 'Créer le projet' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Refonte Portail' })).toBeVisible()

  // Ingérer un fichier .eml contenant une image PNG 1x1 en pièce jointe
  await page.getByRole('link', { name: /Boîte d’ingestion/ }).click()
  const pngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2IoAAAAASUVORK5CYII='
  const rawEml = [
    'From: Paul <paul@example.com>',
    'To: Equipe <equipe@example.com>',
    'Subject: CR Atelier Portail & relance',
    'Date: Tue, 24 Nov 2026 11:00:00 +0100',
    'Message-ID: <e2e-mail-01@example.com>',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="M4BOUND"',
    '',
    '--M4BOUND',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'Validation portail OK. Pense aussi à répondre à Yannick.',
    '--M4BOUND',
    'Content-Type: image/png; name="maquette.png"',
    'Content-Disposition: attachment; filename="maquette.png"',
    'Content-Transfer-Encoding: base64',
    '',
    pngBase64,
    '--M4BOUND--',
  ].join('\r\n')

  await page.evaluate(async (emlText) => {
    const bytes = new TextEncoder().encode(emlText)
    await window.task.ingestion.stageBytes({
      fileName: 'atelier.eml',
      mimeType: 'message/rfc822',
      bytes,
    })
  }, rawEml)

  await page.reload()
  await expect(page.getByText('CR Atelier Portail & relance').first()).toBeVisible()
  await expect(page.getByText('maquette.png')).toBeVisible()

  // Vérifier le stockage local dédupliqué sur disque
  const attDir = join(userDataDir, 'attachments')
  expect(existsSync(attDir)).toBe(true)

  // Réingérer exactement le même .eml doit détecter le doublon
  const dupOutcome = await page.evaluate(async (emlText) => {
    const bytes = new TextEncoder().encode(emlText)
    return window.task.ingestion.stageBytes({
      fileName: 'atelier.eml',
      mimeType: 'message/rfc822',
      bytes,
    })
  }, rawEml)
  expect(dupOutcome.ok).toBe(true)
  if (dupOutcome.ok) {
    expect(dupOutcome.duplicateOfId).toBe(dupOutcome.sourceId)
  }

  // Découper manuellement en 2 sujets : Sujet 1 (Projet Refonte Portail) + Sujet 2 (Transverse Yannick)
  await page.getByLabel('Projet du sujet 1').selectOption({ label: 'Refonte Portail' })
  await page.getByRole('button', { name: 'Découper (+1 sujet)' }).click()
  const addButtons = page.getByRole('button', { name: 'Ajouter une tâche' })
  await addButtons.nth(1).click()
  await page.getByPlaceholder('Action 1…').fill('Répondre à Yannick')
  await page.getByRole('button', { name: /Valider le classement \(2 sujets\)/ }).click()

  // La source reste affichée après validation (post-actions, ADR-028) : on vise le bandeau.
  await expect(page.getByRole('status').getByText(/Enregistré : 1 événement\(s\)/)).toBeVisible()

  // Revoir la source archivée depuis l'historique unifié du projet
  await page.getByRole('link', { name: 'Ouvrir le projet' }).first().click()
  await expect(page.getByRole('button', { name: 'Voir la source' })).toBeVisible()
  await page.getByRole('button', { name: 'Voir la source' }).click()
  await expect(page.getByRole('heading', { name: 'Source brute archivée' })).toBeVisible()
  await expect(page.getByAltText('maquette.png')).toBeVisible()
  await page.getByRole('button', { name: 'Fermer' }).click()
  await first.app.close()

  // Vérifier aussi que la tâche transverse issue du split est bien présente au redémarrage
  const second = await launch()
  await second.page.getByRole('link', { name: 'Planification', exact: true }).click()
  await expect(second.page.getByText('Répondre à Yannick')).toBeVisible()
})

test('M5 : configuration IA (apiKeyHelper / token), analyse multi-sujets, validation humaine et clôture de tâche', async ({
  launch,
}) => {
  // Démarre une passerelle Messages locale factice pour valider le pipeline complet sans réseau externe.
  let seenAuth = ''
  let targetProjectId = ''
  let targetTaskId = ''
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => {
      seenAuth = String(req.headers['x-api-key'] ?? '')
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        max_tokens?: number
      }
      const replyText =
        body.max_tokens === 16
          ? 'ok'
          : JSON.stringify({
              splits: [
                {
                  title: 'Architecture Okta validée',
                  raw_excerpt: 'Paul valide Okta.',
                  summary: 'Architecture Okta validée par Paul par e-mail.',
                  event_type: 'email',
                  occurred_at: '2026-11-25',
                  reason: 'Correspond au projet IAM',
                  target: { kind: 'project', project_id: targetProjectId },
                  topics: [],
                  tasks: [
                    {
                      title: 'Publier le compte-rendu IAM',
                      description: '',
                      priority: 'high',
                      due_date: '2026-12-02',
                    },
                  ],
                  close_task_ids: [targetTaskId],
                },
                {
                  title: 'Relance Yannick',
                  raw_excerpt: 'Pense à rappeler Yannick.',
                  summary: 'Rappeler Yannick pour le point transverse.',
                  event_type: 'update',
                  occurred_at: '2026-11-25',
                  reason: 'Action hors projet',
                  target: { kind: 'transverse' },
                  topics: [],
                  tasks: [
                    {
                      title: 'Rappeler Yannick',
                      description: '',
                      priority: 'medium',
                      due_date: null,
                    },
                  ],
                  close_task_ids: [],
                },
              ],
            })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ content: [{ type: 'text', text: replyText }] }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as AddressInfo | null
  if (!addr) throw new Error('Port local indisponible')
  const baseUrl = `http://127.0.0.1:${addr.port}`

  try {
    const first = await launch()
    const page = first.page

    // 1. Créer un projet et une tâche en attente de réponse qui sera clôturée par l'e-mail
    const seed = await page.evaluate(async () => {
      const p = await window.task.workspace.projectCreate({
        name: 'Migration IAM',
        code: 'IAM',
        aliases: ['Okta'],
        color: '#dd2a80',
      })
      if (!p.ok) throw new Error('projectCreate failed')
      const t = await window.task.workspace.taskCreate({
        projectId: p.value.id,
        title: 'Attendre validation Paul',
        columnStatus: 'waiting',
      })
      if (!t.ok) throw new Error('taskCreate failed')
      return { projectId: p.value.id, taskId: t.value.id }
    })
    targetProjectId = seed.projectId
    targetTaskId = seed.taskId

    // 2. Configurer l'IA dans Paramètres (URL locale + token) et tester la connexion
    await page.getByRole('link', { name: 'Paramètres', exact: true }).click()
    await page.getByRole('switch', { name: /Autoriser l’analyse par l’IA/i }).click()
    await page.getByLabel('URL de base de l’API').fill(baseUrl)
    await page.getByLabel('Token / clé API').fill('sk-ant-e2e-test-123456')
    await page.getByRole('button', { name: 'Enregistrer et tester la connexion' }).click()
    await expect(page.getByText('Connexion réussie.')).toBeVisible()
    expect(seenAuth).toBe('sk-ant-e2e-test-123456')

    // 3. Ingérer un e-mail puis lancer l'analyse IA (file de revue sans écriture directe)
    await page.getByRole('link', { name: /Boîte d’ingestion/ }).click()
    await page.getByRole('button', { name: 'Coller un texte brut' }).click()
    await page
      .getByPlaceholder(/Colle ici un message Teams/i)
      .fill(
        'De: Paul\nObjet: Re: Validation IAM\nPaul valide Okta. Pense aussi à rappeler Yannick.',
      )
    await page.getByRole('button', { name: 'Ingérer l’extrait' }).click()
    await expect(page.getByRole('button', { name: 'Analyser avec l’IA' })).toBeEnabled()
    await page.getByRole('button', { name: 'Analyser avec l’IA' }).click()

    await expect(page.getByText(/2 sujets proposés par/)).toBeVisible()
    await expect(page.getByText('Clôturer : Attendre validation Paul')).toBeVisible()

    // 4. Valider la proposition humaine
    await page.getByRole('button', { name: 'Valider la proposition (2 sujets)' }).click()
    await expect(page.getByText(/Proposition IA validée :/)).toBeVisible()

    // 5. Vérifier dans Planification que la nouvelle tâche existe et que l'ancienne est clôturée
    await page.getByRole('link', { name: 'Planification', exact: true }).click()
    await expect(
      page.getByRole('region', { name: 'Colonne Terminée' }).getByText('Attendre validation Paul'),
    ).toBeVisible()
    await expect(page.getByText('Publier le compte-rendu IAM')).toBeVisible()
    await expect(page.getByText('Rappeler Yannick')).toBeVisible()
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('M5 Google : sélection du fournisseur Google (Gemini), test de connexion et analyse', async ({
  launch,
}) => {
  let seenGoogleKey = ''
  let seenUrl = ''
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => {
      seenGoogleKey = String(req.headers['x-goog-api-key'] ?? '')
      seenUrl = req.url ?? ''
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        generationConfig?: { maxOutputTokens?: number }
      }
      const replyText =
        body.generationConfig?.maxOutputTokens === 16
          ? 'ok'
          : JSON.stringify({
              splits: [
                {
                  title: 'Action Gemini détectée',
                  raw_excerpt: 'Préparer la démo Gemini',
                  summary: 'Action détectée par Google Gemini.',
                  event_type: 'update',
                  occurred_at: '2026-11-25',
                  reason: 'Action hors projet',
                  target: { kind: 'transverse' },
                  topics: [],
                  tasks: [
                    {
                      title: 'Préparer la démo Gemini',
                      description: '',
                      priority: 'high',
                      due_date: null,
                    },
                  ],
                  close_task_ids: [],
                },
              ],
            })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: replyText }] } }] }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as AddressInfo | null
  if (!addr) throw new Error('Port local indisponible')
  const baseUrl = `http://127.0.0.1:${addr.port}`

  try {
    const { page } = await launch()
    await page.getByRole('link', { name: 'Paramètres', exact: true }).click()
    await page.getByRole('switch', { name: /Autoriser l’analyse par l’IA/i }).click()
    await page.getByRole('radio', { name: 'Google (Gemini)' }).click()
    await expect(page.getByLabel('Modèle')).toHaveValue('gemini-2.5-flash')
    await page.getByLabel('URL de base de l’API').fill(baseUrl)
    await page.getByLabel('Token / clé API').fill('AIzaGoogleE2EKey123')
    await page.getByRole('button', { name: 'Enregistrer et tester la connexion' }).click()
    await expect(page.getByText('Connexion réussie.')).toBeVisible()
    expect(seenGoogleKey).toBe('AIzaGoogleE2EKey123')
    expect(seenUrl).toBe('/v1beta/models/gemini-2.5-flash:generateContent')

    // Ouvrir le panneau Journaux depuis la barre du bas et vérifier les traces IA expurgées
    await page.getByRole('button', { name: 'Journaux' }).click()
    await expect(page.getByRole('heading', { name: 'Journaux d’application' })).toBeVisible()
    await expect(page.getByText(/\[IA\] Connexion réussie \(google/)).toBeVisible()
    await page.getByRole('button', { name: 'Fermer' }).click()

    await page.getByRole('link', { name: /Boîte d’ingestion/ }).click()
    await page.getByRole('button', { name: 'Coller un texte brut' }).click()
    await page
      .getByPlaceholder(/Colle ici un message Teams/i)
      .fill('Penser à préparer la démo Gemini cette semaine.')
    await page.getByRole('button', { name: 'Ingérer l’extrait' }).click()
    await page.getByRole('button', { name: 'Analyser avec l’IA' }).click()
    await expect(page.getByText(/1 sujet proposé par gemini-2.5-flash/)).toBeVisible()
    await page.getByRole('button', { name: 'Valider la proposition (1 sujet)' }).click()
    await expect(page.getByText(/Proposition IA validée :/)).toBeVisible()
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('M6 : bulle IA, briefing quotidien, recherche plein texte FTS5 et Ctrl+K', async ({
  launch,
}) => {
  let projectId = ''
  let taskId = ''
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        system?: string
        max_tokens?: number
      }
      let replyText = 'ok'
      if (body.max_tokens !== 16) {
        if (body.system?.includes('assistant conversationnel')) {
          replyText = JSON.stringify({
            summary: 'Consigner la validation sur Migration IAM et terminer la tâche.',
            operations: [
              {
                kind: 'add_project_event',
                project_id: projectId,
                event_type: 'meeting',
                occurred_at: '2026-11-25',
                title: 'Audit validé avec Marc',
                content: 'Audit IAM clôturé.',
              },
              { kind: 'complete_task', task_id: taskId },
            ],
          })
        } else {
          replyText = JSON.stringify({
            summary_markdown: '### Priorités du jour\n- Vérifier la clôture Migration IAM',
            highlighted_task_ids: [],
          })
        }
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ content: [{ type: 'text', text: replyText }] }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as AddressInfo | null
  if (!addr) throw new Error('Port local indisponible')
  const baseUrl = `http://127.0.0.1:${addr.port}`

  try {
    const { page } = await launch()

    const seed = await page.evaluate(async () => {
      const p = await window.task.workspace.projectCreate({
        name: 'Migration IAM',
        code: 'IAM',
        color: '#dd2a80',
      })
      if (!p.ok) throw new Error('projectCreate failed')
      const t = await window.task.workspace.taskCreate({
        projectId: p.value.id,
        title: 'Audit accès Marc',
      })
      if (!t.ok) throw new Error('taskCreate failed')
      return { projectId: p.value.id, taskId: t.value.id }
    })
    projectId = seed.projectId
    taskId = seed.taskId

    await page.getByRole('link', { name: 'Paramètres', exact: true }).click()
    await page.getByRole('switch', { name: /Autoriser l’analyse par l’IA/i }).click()
    await page.getByLabel('URL de base de l’API').fill(baseUrl)
    await page.getByLabel('Token / clé API').fill('sk-ant-m6-e2e-123456')
    await page.getByRole('button', { name: 'Enregistrer et tester la connexion' }).click()
    await expect(page.getByText('Connexion réussie.')).toBeVisible()

    // 1. Bulle IA d'actions conversationnelles (envoi par Entrée + ancrage latéral)
    await page.getByRole('button', { name: 'Ouvrir la bulle IA' }).click()
    await page.getByRole('button', { name: 'Ancrer à droite' }).click()
    await expect(page.getByRole('complementary', { name: 'Assistant IA latéral' })).toBeVisible()
    const chatBox = page.getByPlaceholder(/Discute avec l’assistant/i)
    await chatBox.fill('J’ai terminé l’audit avec Marc sur Migration IAM.')
    await chatBox.press('Enter')
    await expect(page.getByText('Terminer la tâche : « Audit accès Marc »')).toBeVisible()
    await page.getByRole('button', { name: 'Appliquer' }).click()
    await expect(page.getByText('Actions appliquées')).toBeVisible()
    await expect(page.getByText(/1 fait\(s\), 1 tâche\(s\) terminée\(s\)/)).toBeVisible()
    await page.getByRole('button', { name: 'Passer en bulle flottante' }).click()
    await page.getByRole('button', { name: 'Fermer la bulle IA' }).click()

    // 2. Briefing quotidien IA dans le Cockpit
    await page.getByRole('link', { name: 'Cockpit', exact: true }).click()
    await page.getByRole('button', { name: 'Générer le briefing' }).click()
    await expect(page.getByText('Vérifier la clôture Migration IAM')).toBeVisible()

    // 3. Recherche plein texte FTS5 via Ctrl+K
    await page.keyboard.press('Control+k')
    await expect(
      page.getByRole('heading', { name: 'Recherche globale & navigation' }),
    ).toBeVisible()
    await page.getByLabel('Rechercher dans Task').fill('Audit')
    await expect(page.getByText('Audit validé avec Marc')).toBeVisible()
    await page.getByRole('button', { name: /Audit validé avec Marc/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Migration IAM' })).toBeVisible()
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('Documentation structurée par projet : sommaire hiérarchique, proposition IA validée et FTS5', async ({
  launch,
}) => {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        max_tokens?: number
        system?: string
      }
      let replyText = 'ok'
      if (body.max_tokens !== 16 && body.system?.includes('architecte documentaire')) {
        replyText = JSON.stringify({
          summary: 'Ajout de la page Décisions & Architecture.',
          operations: [
            {
              kind: 'create_page',
              title: 'Décisions & Architecture',
              parent_id: null,
              body_markdown: '# Décisions\n\nChoix validé : PostgreSQL.',
              reason: 'Synthèse des choix techniques du projet.',
            },
          ],
        })
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          id: 'msg_docs_1',
          type: 'message',
          role: 'assistant',
          content: [{ type: 'text', text: replyText }],
        }),
      )
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as AddressInfo | null
  if (!addr) throw new Error('Port local indisponible')
  const baseUrl = `http://127.0.0.1:${addr.port}`

  try {
    const { page } = await launch()

    const projectId = await page.evaluate(async () => {
      const p = await window.task.workspace.projectCreate({
        name: 'Atlas Data',
        code: 'ATL',
        color: '#4658cf',
      })
      if (!p.ok) throw new Error('projectCreate failed')
      return p.value.id
    })

    // 1. Configurer l'IA sur le serveur local
    await page.getByRole('link', { name: 'Paramètres', exact: true }).click()
    await page.getByRole('switch', { name: /Autoriser l’analyse par l’IA/i }).click()
    await page.getByLabel('URL de base de l’API').fill(baseUrl)
    await page.getByLabel('Token / clé API').fill('sk-ant-docs-e2e-123456')
    await page.getByRole('button', { name: 'Enregistrer et tester la connexion' }).click()
    await expect(page.getByText('Connexion réussie.')).toBeVisible()

    // 2. Ouvrir le projet -> onglet Documentation -> créer une page et une sous-page
    await page
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('link', { name: 'Projets', exact: true })
      .click()
    await page.getByRole('link', { name: /Atlas Data/ }).click()
    await page.getByRole('radio', { name: /Documentation/ }).click()

    await page.getByRole('button', { name: 'Créer une première page' }).click()
    await page.getByLabel('Titre de la page').fill('Vue d’ensemble')
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByText('Page enregistrée.')).toBeVisible()

    await page.getByRole('button', { name: /Ajouter une sous-page à Vue d’ensemble/ }).click()
    await expect(page.getByLabel('Titre de la page')).toHaveValue('Nouvelle sous-page')

    // 3. Générer une proposition IA et la valider
    await page.getByRole('button', { name: 'Mettre à jour la doc avec l’IA' }).click()
    await expect(
      page.getByText('Proposition de mise à jour documentaire (validation requise)'),
    ).toBeVisible()
    await page.getByRole('button', { name: /Appliquer la sélection/ }).click()
    await expect(page.getByText('Documentation mise à jour après validation.')).toBeVisible()
    await expect(page.getByLabel('Titre de la page')).toHaveValue('Décisions & Architecture')

    // 4. Retrouver la page via Ctrl+K (FTS5)
    await page.getByRole('link', { name: 'Cockpit', exact: true }).click()
    await page.keyboard.press('Control+k')
    await page.getByLabel('Rechercher dans Task').fill('PostgreSQL')
    await expect(page.getByText('Décisions & Architecture')).toBeVisible()
    await page.getByRole('button', { name: /Décisions & Architecture/ }).click()
    await expect(page.getByLabel('Titre de la page')).toHaveValue('Décisions & Architecture')
    expect(projectId).toBeTruthy()
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('Assistant IA latéral : message immédiat, indicateur de réflexion, Markdown, redimensionnement et capture', async ({
  launch,
}) => {
  let callIndex = 0
  let capturedProjectId = ''
  const server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        max_tokens?: number
      }
      // Briefing quotidien généré à l'ouverture (2048 tokens) : sans rapport avec le fil de discussion.
      if (body.max_tokens === 2048) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  summary_markdown: 'Briefing de test.',
                  highlighted_task_ids: [],
                }),
              },
            ],
          }),
        )
        return
      }
      if (body.max_tokens === 16) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            content: [{ type: 'text', text: 'ok' }],
          }),
        )
        return
      }
      callIndex += 1
      setTimeout(() => {
        const replyText =
          callIndex === 1
            ? JSON.stringify({
                summary:
                  'Pour **Network IA Experience**, voici les outils clés :\n- **NetBox** pour la source de vérité réseau\n- **Prometheus** pour la télémétrie\n\nSouhaites-tu que je crée une tâche pour intégrer NetBox ?',
                operations: [],
              })
            : JSON.stringify({
                summary: 'Voici la tâche proposée sur le projet actif :',
                operations: [
                  {
                    kind: 'create_task',
                    project_id: capturedProjectId,
                    title: 'Intégrer NetBox',
                    description: 'Connecter le chatbot à NetBox',
                    priority: 'high',
                    due_date: null,
                  },
                ],
              })
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ content: [{ type: 'text', text: replyText }] }))
      }, 350)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as AddressInfo | null
  if (!addr) throw new Error('Port local indisponible')
  const baseUrl = `http://127.0.0.1:${addr.port}`

  try {
    const { page } = await launch()
    await page.setViewportSize({ width: 1400, height: 860 })

    const projectId = await page.evaluate(async () => {
      const p = await window.task.workspace.projectCreate({
        name: 'Network IA Experience',
        code: 'NET',
        description: 'Chatbot d’investigation réseau',
        color: '#dd2a80',
      })
      if (!p.ok) throw new Error('projectCreate failed')
      return p.value.id
    })
    capturedProjectId = projectId

    await page.getByRole('link', { name: 'Paramètres', exact: true }).click()
    await page.getByRole('switch', { name: /Autoriser l’analyse par l’IA/i }).click()
    await page.getByLabel('URL de base de l’API').fill(baseUrl)
    await page.getByLabel('Token / clé API').fill('sk-ant-chat-e2e-123456')
    await page.getByRole('button', { name: 'Enregistrer et tester la connexion' }).click()
    await expect(page.getByText('Connexion réussie.')).toBeVisible()

    // Ouvrir le projet -> ancrer l'assistant à droite -> redimensionner
    await page
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('link', { name: 'Projets', exact: true })
      .click()
    await page.getByRole('link', { name: /Network IA Experience/ }).click()
    await page.getByRole('button', { name: 'Ouvrir la bulle IA' }).click()
    await page.getByRole('button', { name: 'Ancrer à droite' }).click()

    const aside = page.getByRole('complementary', { name: 'Assistant IA latéral' })
    await expect(aside).toBeVisible()
    await expect(aside.getByText('Projet actif : Network IA Experience')).toBeVisible()

    const beforeBox = await aside.boundingBox()
    const separator = page.getByRole('separator', { name: 'Redimensionner le panneau IA' })
    const sepBox = await separator.boundingBox()
    if (!beforeBox || !sepBox) throw new Error('Panneau latéral introuvable')

    await page.mouse.move(sepBox.x + sepBox.width / 2, sepBox.y + sepBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(sepBox.x - 100, sepBox.y + sepBox.height / 2, { steps: 5 })
    await page.mouse.up()

    const afterBox = await aside.boundingBox()
    expect(afterBox?.width ?? 0).toBeGreaterThan(beforeBox.width + 60)

    // Envoyer un message : affichage optimiste immédiat + indicateur "L'assistant réfléchit…"
    const chatBox = page.getByPlaceholder(/Discute avec l’assistant/i)
    await chatBox.fill('Quels outils penses-tu qu’il serait intéressant d’intégrer ?')
    await chatBox.press('Enter')

    await expect(chatBox).toHaveValue('')
    await expect(
      aside.getByText('Quels outils penses-tu qu’il serait intéressant d’intégrer ?'),
    ).toBeVisible()
    await expect(aside.getByText('L’assistant réfléchit…')).toBeVisible()

    // Réponse Markdown propre (sans JSON brut)
    await expect(aside.locator('strong', { hasText: 'NetBox' })).toBeVisible()
    await expect(aside.getByText('"operations"')).toHaveCount(0)

    // Second tour : demande d'action -> plan validable -> application
    await chatBox.fill('Oui, crée la tâche pour NetBox')
    await chatBox.press('Enter')
    await expect(
      aside.getByText('Créer la tâche (Network IA Experience) : « Intégrer NetBox »'),
    ).toBeVisible()
    await aside.getByRole('button', { name: 'Appliquer' }).click()
    await expect(
      aside.getByText(/0 fait\(s\), 0 tâche\(s\) terminée\(s\), 1 créée\(s\)/),
    ).toBeVisible()
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
