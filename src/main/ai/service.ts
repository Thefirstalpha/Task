import { homedir } from 'node:os'
import { join } from 'node:path'
import type {
  AiAnalyzeOutcome,
  AiExtractOutcome,
  AiImpactOutcome,
  AiBriefingOutcome,
  AiChatMessage,
  AiChatPageContext,
  AiChatPlanOutcome,
  AiConfigPatch,
  AiConfigView,
  AiDocProposal,
  AiDocProposalOutcome,
  AiReformatOutcome,
  AiFailureReason,
  AiProposal,
  AiTestOutcome,
  AiUpdateOutcome,
  DetectedClaudeHelper,
} from '@shared/ai/model'
import { todayIsoDate } from '@shared/dates'
import type {
  ProjectSummary,
  SourceItemSummary,
  TaskSummary,
  TransverseTopicSummary,
  WorkspaceResult,
} from '@shared/workspace/model'
import { logger } from '../logger'
import type { VaultManager } from '../vault/vault-manager'
import {
  buildChatActionPrompt,
  buildDailyBriefingPrompt,
  buildSourceToolResult,
  MAX_CHAT_TOOL_ROUNDS,
  parseChatModelOutput,
  parseChatToolCalls,
  resolveDailyBriefing,
  type ActiveProjectChatDetail,
  type PropertyForAgent,
  type AiChatToolCall,
  type AiChatToolResult,
} from './assistant'
import { ApiKeyHelperError, readClaudeHelper, runApiKeyHelper } from './api-key-helper'
import type { AiUsageFeature } from '@shared/ai/model'
import { buildReformatPrompt, resolveReformattedNote, type NoteReformatContext } from './notes'
import { fitImageDataUrlForAi } from './image-resize'
import type { AiUsageTokens } from '@shared/ai/pricing'
import { AiClientError, callMessages } from './client'
import {
  buildReminderPrompt,
  localReminderItems,
  resolveReminderItems,
  type ReminderItem,
} from './reminders'
import type { ReminderCandidate } from '../reminders/reminder-rules'
import type { AiConfigStore } from './config-store'
import {
  buildProjectDocsPrompt,
  describeProjectDocProposalIssues,
  resolveProjectDocProposal,
} from './docs'
import { buildExtractPrompt, resolveAiExtract } from './extract'
import { appendWorkContext } from './work-context'
import { buildImpactPrompt, IMPACT_MAX_PROJECTS, resolveImpactPlan } from './impact'
import { buildLocalExtract } from '@shared/ai/extract'
import type { EntityProperty } from '@shared/properties'
import { localDateTimeOf } from '@shared/scheduled-reminders'
import {
  buildAnalysisPrompt,
  extractJsonObject,
  resolveProposal,
  type AnalysisContext,
} from './proposal'

interface AiServiceDependencies {
  config: AiConfigStore
  vault: Pick<VaultManager, 'status' | 'workspace'>
  /** Chemin du `settings.json` Claude (surchargeable pour les tests). */
  claudeSettingsPath?: string
  /** Implémentation HTTP des appels fournisseur (pile réseau Chromium en production). */
  fetchImpl?: typeof fetch
  /** Lit une image jointe (data URL) à partir de sa référence de stockage locale. */
  readImage?: (storageRef: string) => Promise<string | null>
  /** Réglage « analyse des images » : faux par défaut, les images restent alors locales. */
  isImageAnalysisEnabled?: () => boolean
}

const OP_ANALYZE = 'Analyse de source'
const OP_EXTRACT = 'Structuration de source'
const OP_IMPACT = 'Post-actions de source'
const OP_CHAT = 'Assistant'
const OP_BRIEFING = 'Briefing quotidien'
const OP_REMINDERS = 'Rappels'
const OP_REFORMAT = 'Reformulation de note'
const OP_DOCS = 'Proposition de documentation'

const MAX_IMAGES_PER_ANALYSIS = 4
/** Réponse de la bulle IA et des propositions de documentation : des pages complètes en JSON. */
const CHAT_MAX_OUTPUT_TOKENS = 16_000
/** Une réponse longue prend plus que les 90 s par défaut du client. */
const CHAT_TIMEOUT_MS = 180_000
const IMAGE_ANALYSIS_HINT =
  'Les images jointes sont des captures de documents, souvent des tableaux. Lis-les, reproduis leur texte et leurs tableaux dans le contenu, puis analyse-les comme le reste de la source.'

/** Échecs attendus (réglages, source vide) : journalisés en info, pas en avertissement. */
const EXPECTED_FAILURES: ReadonlySet<AiFailureReason> = new Set([
  'disabled',
  'not-configured',
  'empty-source',
  'images-disabled',
])

/** Extrait l'objet JSON de la réponse ; journalise (sans contenu) pourquoi il est illisible. */
function parseModelJson(answer: string, operation: string): unknown {
  const parsed = extractJsonObject(answer)
  if (parsed === null) {
    const ending = answer.trimEnd().endsWith('}') ? '' : ', ne se termine pas par « } »'
    logger.warn(
      `[IA] ${operation} : aucun objet JSON lisible dans la réponse (${answer.length} car.${ending}).`,
    )
  }
  return parsed
}

/** Erreur « sortie inexploitable » avec un détail lisible, journalisé sans contenu. */
function invalidOutput(operation: string, raw: unknown, issues?: string): AiClientError {
  if (raw === null)
    return new AiClientError('invalid-output', 'réponse JSON illisible ou incomplète')
  const keys =
    typeof raw === 'object' && !Array.isArray(raw)
      ? Object.keys(raw).slice(0, 10).join(', ')
      : Array.isArray(raw)
        ? 'tableau'
        : typeof raw
  logger.warn(
    `[IA] ${operation} : JSON non conforme au format attendu (clés reçues : ${keys || 'aucune'})${issues ? ` — ${issues}` : ''}.`,
  )
  return new AiClientError('invalid-output', 'JSON non conforme au format attendu')
}

function unwrap<T>(result: WorkspaceResult<T>): T {
  if (!result.ok)
    throw new AiClientError(result.error === 'not-found' ? 'not-found' : 'vault-unavailable')
  return result.value
}

/**
 * Orchestration IA côté main : jamais d'appel sans configuration explicite et consentement
 * (`enabled`), jamais d'écriture directe dans les données (la proposition attend la validation).
 */
export class AiService {
  private readonly config: AiConfigStore
  private readonly vault: AiServiceDependencies['vault']
  private readonly claudeSettingsPath: string
  private readonly fetchImpl: typeof fetch | undefined
  private readonly readImage: AiServiceDependencies['readImage']
  private readonly isImageAnalysisEnabled: () => boolean

  constructor({
    config,
    vault,
    claudeSettingsPath,
    fetchImpl,
    readImage,
    isImageAnalysisEnabled,
  }: AiServiceDependencies) {
    this.config = config
    this.vault = vault
    this.fetchImpl = fetchImpl
    this.readImage = readImage
    this.isImageAnalysisEnabled = isImageAnalysisEnabled ?? (() => false)
    this.claudeSettingsPath = claudeSettingsPath ?? join(homedir(), '.claude', 'settings.json')
  }

  getConfig(): AiConfigView {
    return this.config.view()
  }

  updateConfig(patch: AiConfigPatch): Promise<AiUpdateOutcome> {
    return this.config.update(patch)
  }

  detectClaudeHelper(): Promise<DetectedClaudeHelper> {
    return readClaudeHelper(this.claudeSettingsPath)
  }

  /** Journalise la consommation d'un appel (coût estimé) ; ne fait jamais échouer l'appel IA. */
  private recordUsage(feature: AiUsageFeature, view: AiConfigView, usage: AiUsageTokens): void {
    void this.vault
      .workspace('aiUsageRecord', {
        feature,
        provider: view.provider,
        model: view.model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cacheReadTokens: usage.cacheReadTokens,
        cacheWriteTokens: usage.cacheWriteTokens,
      })
      .catch((error: unknown) => {
        logger.warn(`[IA] Suivi de consommation non enregistré : ${String(error)}`)
      })
  }

  /**
   * Contexte de travail de l'utilisateur à joindre aux appels IA (ADR-034). Ne fait jamais échouer
   * l'appel : coffre indisponible ou lecture en erreur → aucun contexte joint.
   */
  private async loadWorkContext(): Promise<string> {
    try {
      if (this.vault.status().state !== 'ready') return ''
      const result = await this.vault.workspace('workContextGet', {})
      return result?.ok && typeof result.value?.contentMarkdown === 'string'
        ? result.value.contentMarkdown
        : ''
    } catch (error) {
      logger.warn(`[IA] Contexte de travail non lu : ${String(error)}`)
      return ''
    }
  }

  private async resolveCredential(view: AiConfigView): Promise<string> {
    const secrets = this.config.secrets()
    if (view.authMode === 'token') {
      if (!secrets.token) throw new AiClientError('not-configured')
      return secrets.token
    }
    try {
      return await runApiKeyHelper(secrets.helperCommand)
    } catch (error) {
      if (error instanceof ApiKeyHelperError && error.kind === 'empty-command') {
        throw new AiClientError('not-configured')
      }
      logger.warn('Échec de l’exécution de apiKeyHelper (sortie non journalisée).')
      throw new AiClientError('helper-failed')
    }
  }

  private checkReady(): AiConfigView {
    const view = this.config.view()
    if (!view.enabled) throw new AiClientError('disabled')
    if (!view.ready) throw new AiClientError('not-configured')
    return view
  }

  /** Traduit l'erreur en motif d'échec et la journalise toujours (opération, motif, détail). */
  private static failureOf(
    error: unknown,
    operation: string,
  ): { reason: AiFailureReason; detail?: string } {
    if (error instanceof AiClientError) {
      const line = `[IA] ${operation} en échec : ${error.reason}${error.detail ? ` — ${error.detail}` : ''}`
      if (EXPECTED_FAILURES.has(error.reason)) logger.info(line)
      else logger.warn(line)
      return error.detail
        ? { reason: error.reason, detail: error.detail }
        : { reason: error.reason }
    }
    logger.error(`[IA] ${operation} : erreur inattendue`, error)
    return { reason: 'provider-error' }
  }

  async testConnection(): Promise<AiTestOutcome> {
    try {
      const view = this.checkReady()
      logger.info(
        `[IA] Test de connexion (${view.provider} · ${view.model} · mode ${view.authMode})…`,
      )
      const credential = await this.resolveCredential(view)
      await callMessages({
        fetchImpl: this.fetchImpl,
        onUsage: (usage) => this.recordUsage('test', view, usage),
        provider: view.provider,
        authMode: view.authMode,
        baseUrl: view.baseUrl,
        model: view.model,
        credential,
        system: 'Réponds uniquement par le mot : ok',
        user: 'ping',
        maxTokens: 16,
        timeoutMs: 30_000,
      })
      logger.info(`[IA] Connexion réussie (${view.provider} · ${view.model}).`)
      return { ok: true }
    } catch (error) {
      return { ok: false, ...AiService.failureOf(error, 'Test de connexion') }
    }
  }

  private async buildContext(): Promise<AnalysisContext> {
    const [projects, tasks, topics] = await Promise.all([
      this.vault.workspace('projectsList', { includeArchived: false }),
      this.vault.workspace('tasksList', { includeDone: false }),
      this.vault.workspace('topicsList', { includeArchived: false }),
    ])
    const projectList: ProjectSummary[] = unwrap(projects).filter(
      (project) => project.status === 'active' || project.status === 'paused',
    )
    const taskList: TaskSummary[] = unwrap(tasks)
    const topicList: TransverseTopicSummary[] = unwrap(topics)
    const projectNames = new Map(projectList.map((project) => [project.id, project.name]))
    return {
      today: todayIsoDate(),
      projects: projectList.map((project) => ({
        id: project.id,
        name: project.name,
        code: project.code,
        aliases: project.aliases,
        description: project.description,
      })),
      openTasks: taskList.map((task) => ({
        id: task.id,
        title: task.title,
        projectName: task.projectId ? (projectNames.get(task.projectId) ?? null) : null,
        columnStatus: task.columnStatus,
        priority: task.priority,
        dueDate: task.dueDate,
        waitingOn: task.waitingOn,
        description: task.description,
      })),
      topics: topicList.map((topic) => ({ id: topic.id, name: topic.name })),
    }
  }

  /**
   * Images jointes à envoyer au fournisseur, seulement si le réglage l'autorise. `skipped` compte
   * celles qui restent locales (réglage désactivé, trop grandes, illisibles).
   */
  private async imagesForAnalysis(
    source: SourceItemSummary,
  ): Promise<{ images: { mimeType: string; data: string }[]; skipped: number }> {
    const attachments = source.attachments.filter((attachment) => attachment.isImage)
    if (attachments.length === 0) return { images: [], skipped: 0 }
    if (!this.isImageAnalysisEnabled() || !this.readImage) {
      return { images: [], skipped: attachments.length }
    }
    const images: { mimeType: string; data: string }[] = []
    for (const attachment of attachments.slice(0, MAX_IMAGES_PER_ANALYSIS)) {
      const dataUrl = await this.readImage(attachment.storageRef)
      const parsed = dataUrl ? await fitImageDataUrlForAi(dataUrl) : null
      if (parsed) images.push(parsed)
    }
    return { images, skipped: attachments.length - images.length }
  }

  /**
   * Analyse une source déjà ingérée et enregistre la proposition (à valider). Seul le texte est
   * transmis (les images ne sont pas envoyées) : contenu de la source, projets, tâches ouvertes.
   */
  async analyzeSource(sourceId: string): Promise<AiAnalyzeOutcome> {
    try {
      if (this.vault.status().state !== 'ready') throw new AiClientError('vault-unavailable')
      const view = this.checkReady()
      const source: SourceItemSummary = unwrap(
        await this.vault.workspace('sourceGet', { id: sourceId }),
      )
      const attachmentText = source.attachments
        .map((attachment) => attachment.extractedText)
        .filter((value) => value.trim() !== '')
        .join('\n\n')
      const rawText = [source.rawText, attachmentText].filter((v) => v.trim() !== '').join('\n\n')
      const { images, skipped } = await this.imagesForAnalysis(source)
      if (!rawText.trim() && !source.title.trim() && images.length === 0) {
        if (skipped > 0) {
          throw new AiClientError(
            this.isImageAnalysisEnabled() ? 'images-unavailable' : 'images-disabled',
          )
        }
        throw new AiClientError('empty-source')
      }

      const context = await this.buildContext()
      // Réanalyse d'une source déjà classée : le modèle voit ce qui en est déjà issu.
      const linked =
        source.status === 'pending'
          ? null
          : await this.vault.workspace('sourceEventsList', { sourceId })
      const prompts = buildAnalysisPrompt(
        { ...source, rawText },
        context,
        linked?.ok ? linked.value : [],
      )
      if (images.length > 0) prompts.system = `${prompts.system}\n\n${IMAGE_ANALYSIS_HINT}`
      const credential = await this.resolveCredential(view)
      const answer = await callMessages({
        fetchImpl: this.fetchImpl,
        onUsage: (usage) => this.recordUsage('analysis', view, usage),
        images,
        provider: view.provider,
        authMode: view.authMode,
        baseUrl: view.baseUrl,
        model: view.model,
        credential,
        system: appendWorkContext(prompts.system, await this.loadWorkContext()),
        user: prompts.user,
        maxTokens: 4096,
        jsonMode: true,
      })

      const raw = parseModelJson(answer, OP_ANALYZE)
      const proposal: AiProposal | null = resolveProposal(
        raw,
        context,
        { occurredAt: source.occurredAt },
        { model: view.model, generatedAt: new Date().toISOString() },
      )
      if (!proposal) throw invalidOutput(OP_ANALYZE, raw)

      unwrap(await this.vault.workspace('sourceAnalysisSave', { sourceId, proposal }))
      logger.info(`[IA] Analyse terminée (${view.provider} · ${proposal.splits.length} sujet(s)).`)
      return { ok: true, splitCount: proposal.splits.length }
    } catch (error) {
      return { ok: false, ...AiService.failureOf(error, OP_ANALYZE) }
    }
  }

  /**
   * Enrichit la fiche d'extraction d'une source par l'IA (ADR-026) : type de document, éléments
   * typés avec citation, personnes, dates, description des tableaux. Les tableaux eux-mêmes
   * restent ceux de l'extraction locale. La fiche précédente est remplacée.
   */
  async extractSource(sourceId: string): Promise<AiExtractOutcome> {
    try {
      if (this.vault.status().state !== 'ready') throw new AiClientError('vault-unavailable')
      const view = this.checkReady()
      const source: SourceItemSummary = unwrap(
        await this.vault.workspace('sourceGet', { id: sourceId }),
      )
      const hasText =
        source.rawText.trim() !== '' ||
        source.attachments.some((attachment) => attachment.extractedText.trim() !== '')
      if (!hasText) throw new AiClientError('empty-source')

      const generatedAt = new Date().toISOString()
      const local = buildLocalExtract(source, generatedAt)
      const prompts = buildExtractPrompt(source, local, todayIsoDate())
      const credential = await this.resolveCredential(view)
      const answer = await callMessages({
        fetchImpl: this.fetchImpl,
        onUsage: (usage) => this.recordUsage('analysis', view, usage),
        provider: view.provider,
        authMode: view.authMode,
        baseUrl: view.baseUrl,
        model: view.model,
        credential,
        system: appendWorkContext(prompts.system, await this.loadWorkContext()),
        user: prompts.user,
        maxTokens: CHAT_MAX_OUTPUT_TOKENS,
        timeoutMs: CHAT_TIMEOUT_MS,
        jsonMode: true,
      })
      const raw = parseModelJson(answer, OP_EXTRACT)
      const extract = resolveAiExtract(raw, local, {
        model: view.model,
        generatedAt,
      })
      if (!extract) throw invalidOutput(OP_EXTRACT, raw)

      unwrap(await this.vault.workspace('sourceExtractSave', { sourceId, extract }))
      logger.info(`[IA] Structuration terminée (${extract.items.length} élément(s)).`)
      return { ok: true, itemCount: extract.items.length }
    } catch (error) {
      return { ok: false, ...AiService.failureOf(error, OP_EXTRACT) }
    }
  }

  /**
   * Post-actions d'une source validée (ADR-028) : répercussions proposées sur la documentation,
   * les tâches et les notes des projets où elle a été classée. La proposition est enregistrée
   * pour relecture ; rien n'est appliqué ici.
   */
  async planSourceImpact(sourceId: string): Promise<AiImpactOutcome> {
    try {
      if (this.vault.status().state !== 'ready') throw new AiClientError('vault-unavailable')
      const view = this.checkReady()
      const [sourceRes, extractRes, linkedRes] = await Promise.all([
        this.vault.workspace('sourceGet', { id: sourceId }),
        this.vault.workspace('sourceExtractGet', { sourceId }),
        this.vault.workspace('sourceEventsList', { sourceId }),
      ])
      const source: SourceItemSummary = unwrap(sourceRes)
      const recorded = unwrap(linkedRes)
      const projectIds = [...new Set(recorded.map((event) => event.projectId))].slice(
        0,
        IMPACT_MAX_PROJECTS,
      )
      // Classée hors projet (tâche transverse) : pas de documentation ni de suivi à répercuter.
      if (projectIds.length === 0) return { ok: true, operationCount: 0, saved: false }

      const knownDocPageIds = new Set<string>()
      const projects = (
        await Promise.all(projectIds.map((id) => this.loadProjectDetail(id, knownDocPageIds)))
      ).filter((project): project is ActiveProjectChatDetail => project !== null)
      const context = await this.buildContext()
      const text = [
        source.rawText,
        ...source.attachments
          .filter((attachment) => attachment.extractedText.trim() !== '')
          .map(
            (attachment) =>
              `--- Pièce jointe : ${attachment.filename} ---\n${attachment.extractedText}`,
          ),
      ].join('\n\n')
      const prompts = buildImpactPrompt({
        today: todayIsoDate(),
        source: { title: source.title, kind: source.kind, occurredAt: source.occurredAt, text },
        extract: extractRes.ok ? extractRes.value : null,
        projects,
        recorded,
      })
      const credential = await this.resolveCredential(view)
      const answer = await callMessages({
        fetchImpl: this.fetchImpl,
        onUsage: (usage) => this.recordUsage('analysis', view, usage),
        provider: view.provider,
        authMode: view.authMode,
        baseUrl: view.baseUrl,
        model: view.model,
        credential,
        system: appendWorkContext(prompts.system, await this.loadWorkContext()),
        user: prompts.user,
        maxTokens: CHAT_MAX_OUTPUT_TOKENS,
        timeoutMs: CHAT_TIMEOUT_MS,
        jsonMode: true,
      })
      const raw = parseModelJson(answer, OP_IMPACT)
      const plan = resolveImpactPlan(raw, context, projects, {
        model: view.model,
        generatedAt: new Date().toISOString(),
      })
      if (!plan) throw invalidOutput(OP_IMPACT, raw)

      unwrap(await this.vault.workspace('sourceImpactSave', { sourceId, plan }))
      logger.info(`[IA] Post-actions proposées (${plan.operations.length} opération(s)).`)
      return { ok: true, operationCount: plan.operations.length, saved: true }
    } catch (error) {
      return { ok: false, ...AiService.failureOf(error, OP_IMPACT) }
    }
  }

  /** Génère un plan d'actions validable ou une réponse conversationnelle (bulle/panneau IA). */
  async planChatAction(
    message: string,
    pageContext?: AiChatPageContext,
    history?: AiChatMessage[],
  ): Promise<AiChatPlanOutcome> {
    try {
      if (this.vault.status().state !== 'ready') throw new AiClientError('vault-unavailable')
      const view = this.checkReady()
      const context = await this.buildContext()
      // Rappels programmés (ADR-029) : heure locale et rappels actifs pour « rappelle-moi… ».
      context.nowTime = localDateTimeOf(new Date()).slice(11)
      const remindersRes = await this.vault.workspace('scheduledRemindersList', {})
      context.reminders = remindersRes.ok
        ? remindersRes.value.slice(0, 50).map((reminder) => ({
            id: reminder.id,
            title: reminder.title,
            nextAt: reminder.nextAt,
            repeat: reminder.repeat,
            intervalMinutes: reminder.intervalMinutes,
          }))
        : []
      let activeProjectDetail: ActiveProjectChatDetail | null = null
      let globalDocsSummary: Array<{
        projectId: string
        projectName: string
        pages: Array<{ id: string; parentId: string | null; title: string; bodyMarkdown: string }>
      }> = []
      const knownDocPageIds = new Set<string>()
      if (pageContext?.projectId) {
        activeProjectDetail = await this.loadProjectDetail(pageContext.projectId, knownDocPageIds)
      } else {
        const docResults = await Promise.all(
          context.projects.slice(0, 15).map(async (proj) => {
            const res = await this.vault.workspace('projectDocsList', { projectId: proj.id })
            if (!res.ok || res.value.length === 0) return null
            for (const d of res.value) knownDocPageIds.add(d.id)
            return {
              projectId: proj.id,
              projectName: proj.name,
              pages: res.value.map((d) => ({
                id: d.id,
                parentId: d.parentId,
                title: d.title,
                bodyMarkdown: d.bodyMarkdown,
              })),
            }
          }),
        )
        globalDocsSummary = docResults.filter(
          (item): item is NonNullable<typeof item> => item !== null,
        )
      }
      const credential = await this.resolveCredential(view)
      const prompts = buildChatActionPrompt(
        message,
        context,
        pageContext,
        history,
        activeProjectDetail,
        globalDocsSummary,
      )
      const workContext = await this.loadWorkContext()
      const ask = (system: string, user: string) =>
        callMessages({
          fetchImpl: this.fetchImpl,
          onUsage: (usage) => this.recordUsage('chat', view, usage),
          provider: view.provider,
          authMode: view.authMode,
          baseUrl: view.baseUrl,
          model: view.model,
          credential,
          system: appendWorkContext(system, workContext),
          user,
          // Une documentation complète rédigée d'après une source dépasse largement 4096 tokens.
          maxTokens: CHAT_MAX_OUTPUT_TOKENS,
          timeoutMs: CHAT_TIMEOUT_MS,
          jsonMode: true,
        })
      let answer = await ask(prompts.system, prompts.user)

      // Tours d'outils en lecture seule : les résultats s'accumulent, un appel identique
      // n'est jamais rejoué, et le dernier tour impose une réponse sans nouvel outil.
      const toolResults: AiChatToolResult[] = []
      const doneCalls = new Set<string>()
      for (let round = 1; round <= MAX_CHAT_TOOL_ROUNDS; round++) {
        const toolCalls = parseChatToolCalls(answer, context).filter(
          (call) => !doneCalls.has(JSON.stringify(call)),
        )
        if (toolCalls.length === 0) break
        for (const call of toolCalls) doneCalls.add(JSON.stringify(call))
        logger.info(`[IA] Tour d'outils ${round} : ${toolCalls.length} outil(s) assistant…`)
        toolResults.push(...(await this.runChatTools(toolCalls, knownDocPageIds)))
        const followUp = buildChatActionPrompt(
          message,
          context,
          pageContext,
          history,
          activeProjectDetail,
          globalDocsSummary,
          toolResults,
          { finalToolRound: round === MAX_CHAT_TOOL_ROUNDS },
        )
        answer = await ask(followUp.system, followUp.user)
      }

      const meta = {
        model: view.model,
        generatedAt: new Date().toISOString(),
      }
      const plan = parseChatModelOutput(answer, context, meta, knownDocPageIds)
      if (!plan) throw invalidOutput(OP_CHAT, parseModelJson(answer, OP_CHAT))
      logger.info(`[IA] Réponse assistant générée (${plan.operations.length} opération(s)).`)
      return { ok: true, plan }
    } catch (error) {
      return { ok: false, ...AiService.failureOf(error, OP_CHAT) }
    }
  }

  private async loadProjectDetail(
    projectId: string,
    knownDocPageIds: Set<string>,
  ): Promise<ActiveProjectChatDetail | null> {
    const [projRes, docsRes, eventsRes, notesRes, projectTasksRes] = await Promise.all([
      this.vault.workspace('projectGet', { id: projectId }),
      this.vault.workspace('projectDocsList', { projectId }),
      this.vault.workspace('projectEventsList', { projectId }),
      this.vault.workspace('notesList', { projectId }),
      this.vault.workspace('tasksList', { projectId, includeDone: true }),
    ])
    if (!projRes.ok) return null
    const docPages = docsRes.ok ? docsRes.value : []
    for (const d of docPages) knownDocPageIds.add(d.id)
    const taskList = projectTasksRes.ok ? projectTasksRes.value : []
    // Propriétés typées (ADR-031), cachées comprises : l'agent voit toutes les métadonnées.
    const [projectProps, taskProps] = await Promise.all([
      this.vault.workspace('entityPropertiesList', {
        entityKind: 'project',
        entityIds: [projectId],
        includeHidden: true,
      }),
      taskList.length > 0
        ? this.vault.workspace('entityPropertiesList', {
            entityKind: 'task',
            entityIds: taskList.slice(0, 200).map((t) => t.id),
            includeHidden: true,
          })
        : Promise.resolve(null),
    ])
    const toAgent = (property: EntityProperty): PropertyForAgent => ({
      key: property.key,
      type: property.type,
      value: property.value,
      visibility: property.visibility,
      origin: property.origin,
    })
    const propsByTask = new Map<string, PropertyForAgent[]>()
    for (const property of taskProps?.ok && Array.isArray(taskProps.value) ? taskProps.value : []) {
      const list = propsByTask.get(property.entityId) ?? []
      list.push(toAgent(property))
      propsByTask.set(property.entityId, list)
    }
    return {
      properties:
        projectProps.ok && Array.isArray(projectProps.value) ? projectProps.value.map(toAgent) : [],
      id: projRes.value.id,
      name: projRes.value.name,
      code: projRes.value.code,
      description: projRes.value.description,
      docs: docPages.map((d) => ({
        id: d.id,
        parentId: d.parentId,
        title: d.title,
        bodyMarkdown: d.bodyMarkdown,
      })),
      recentEvents: eventsRes.ok
        ? eventsRes.value.map((e) => ({
            id: e.id,
            sourceId: e.sourceId,
            occurredAt: e.occurredAt,
            eventType: e.eventType,
            title: e.title,
            content: e.content,
          }))
        : [],
      notes: notesRes.ok
        ? notesRes.value.map((n) => ({ title: n.title, bodyMarkdown: n.bodyMarkdown }))
        : [],
      tasks: taskList.map((t) => ({
        id: t.id,
        title: t.title,
        columnStatus: t.columnStatus,
        priority: t.priority,
        dueDate: t.dueDate,
        waitingOn: t.waitingOn,
        description: t.description,
        properties: propsByTask.get(t.id),
      })),
    }
  }

  private async runChatTools(
    calls: AiChatToolCall[],
    knownDocPageIds: Set<string>,
  ): Promise<AiChatToolResult[]> {
    return Promise.all(
      calls.map(async (call): Promise<AiChatToolResult> => {
        if (call.tool === 'get_project_details') {
          const detail = await this.loadProjectDetail(call.projectId, knownDocPageIds)
          return {
            tool: call.tool,
            input: { project_id: call.projectId },
            result: detail,
          }
        }
        if (call.tool === 'get_source') {
          const [res, extractRes] = await Promise.all([
            this.vault.workspace('sourceGet', { id: call.sourceId }),
            // La fiche structurée accompagne seulement le premier morceau.
            call.offset === 0
              ? this.vault.workspace('sourceExtractGet', { sourceId: call.sourceId })
              : Promise.resolve(null),
          ])
          return {
            tool: call.tool,
            input: { source_id: call.sourceId, offset: call.offset },
            result: res.ok
              ? buildSourceToolResult(
                  res.value,
                  call.offset,
                  extractRes?.ok ? extractRes.value : null,
                )
              : { erreur: 'source introuvable' },
          }
        }
        if (call.tool === 'get_event') {
          const res = await this.vault.workspace('projectEventGet', { id: call.eventId })
          return {
            tool: call.tool,
            input: { event_id: call.eventId },
            result: res.ok
              ? {
                  id: res.value.id,
                  projet_id: res.value.projectId,
                  source_id: res.value.sourceId,
                  type: res.value.eventType,
                  date: res.value.occurredAt,
                  titre: res.value.title,
                  contenu: res.value.content,
                  acteurs: res.value.actors,
                }
              : { erreur: 'événement introuvable' },
          }
        }
        if (call.tool === 'search_workspace') {
          const res = await this.vault.workspace('workspaceSearch', { query: call.query })
          return {
            tool: call.tool,
            input: { query: call.query },
            result: res.ok ? res.value.slice(0, 20) : [],
          }
        }
        const res = await this.vault.workspace('notesList', { projectId: null })
        return {
          tool: call.tool,
          input: {},
          result: res.ok
            ? res.value.slice(0, 20).map((n) => ({
                id: n.id,
                title: n.title,
                bodyMarkdown: n.bodyMarkdown.slice(0, 1500),
              }))
            : [],
        }
      }),
    )
  }

  /** Retourne le briefing quotidien en cache ou le génère avec le modèle configuré. */
  async generateDailyBriefing(force = false): Promise<AiBriefingOutcome> {
    try {
      if (this.vault.status().state !== 'ready') throw new AiClientError('vault-unavailable')
      const today = todayIsoDate()
      if (!force) {
        const cached = unwrap(await this.vault.workspace('briefingGet', { date: today }))
        if (cached) return { ok: true, briefing: cached }
      }

      const view = this.checkReady()
      const [overviewRes, projectsRes, tasksRes] = await Promise.all([
        this.vault.workspace('workspaceOverview', {}),
        this.vault.workspace('projectsList', { includeArchived: false }),
        this.vault.workspace('tasksList', { includeDone: false }),
      ])
      const overview = unwrap(overviewRes)
      const projects = unwrap(projectsRes).filter((p) => p.status === 'active')
      const openTasks = unwrap(tasksRes)
      const projectNames = new Map(projects.map((p) => [p.id, p.name]))

      const prompts = buildDailyBriefingPrompt({
        today,
        pendingInboxCount: overview.pendingInboxCount,
        activeProjects: projects.map((p) => ({ name: p.name, openTaskCount: p.openTaskCount })),
        openTasks: openTasks.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.columnStatus,
          priority: t.priority,
          dueDate: t.dueDate,
          waitingOn: t.waitingOn,
          projectName: t.projectId ? (projectNames.get(t.projectId) ?? null) : null,
        })),
      })

      const credential = await this.resolveCredential(view)
      const answer = await callMessages({
        fetchImpl: this.fetchImpl,
        onUsage: (usage) => this.recordUsage('briefing', view, usage),
        provider: view.provider,
        authMode: view.authMode,
        baseUrl: view.baseUrl,
        model: view.model,
        credential,
        system: appendWorkContext(prompts.system, await this.loadWorkContext()),
        user: prompts.user,
        maxTokens: 2048,
        jsonMode: true,
      })

      const knownIds = new Set(openTasks.map((t) => t.id))
      const raw = parseModelJson(answer, OP_BRIEFING)
      const resolved = resolveDailyBriefing(raw, knownIds)
      if (!resolved) throw invalidOutput(OP_BRIEFING, raw)

      const saved = unwrap(
        await this.vault.workspace('briefingSave', {
          briefingDate: today,
          summaryMarkdown: resolved.summaryMarkdown,
          highlightedTaskIds: resolved.highlightedTaskIds,
          model: view.model,
        }),
      )
      logger.info(`[IA] Briefing quotidien généré (${view.provider} · ${today}).`)
      return { ok: true, briefing: saved }
    } catch (error) {
      return { ok: false, ...AiService.failureOf(error, OP_BRIEFING) }
    }
  }

  /**
   * Choisit et rédige les rappels parmi les candidats retenus par les règles locales.
   * IA désactivée, non configurée ou en erreur : repli local, sans appel réseau.
   */
  async planReminders(candidates: readonly ReminderCandidate[]): Promise<ReminderItem[]> {
    if (candidates.length === 0) return []
    try {
      const view = this.checkReady()
      const prompts = buildReminderPrompt({
        nowLabel: new Date().toLocaleString('fr-FR'),
        candidates,
      })
      const credential = await this.resolveCredential(view)
      const answer = await callMessages({
        fetchImpl: this.fetchImpl,
        provider: view.provider,
        authMode: view.authMode,
        baseUrl: view.baseUrl,
        model: view.model,
        credential,
        system: appendWorkContext(prompts.system, await this.loadWorkContext()),
        user: prompts.user,
        maxTokens: 800,
        jsonMode: true,
        onUsage: (usage) => this.recordUsage('reminders', view, usage),
      })
      const raw = parseModelJson(answer, OP_REMINDERS)
      const items = resolveReminderItems(raw, new Set(candidates.map((c) => c.id)))
      if (items) return items
      invalidOutput(OP_REMINDERS, raw)
      logger.warn('[IA] Rappels : réponse inexploitable, repli local.')
    } catch (error) {
      logger.warn(
        `[IA] Rappels : repli local (${AiService.failureOf(error, OP_REMINDERS).reason}).`,
      )
    }
    return localReminderItems(candidates)
  }

  /**
   * Reformate une note avec le contexte du projet. Proposition seulement : l'appelant affiche la
   * version reformatée et l'utilisateur décide de l'appliquer.
   */
  async reformatNote(input: {
    projectId: string | null
    title: string
    bodyMarkdown: string
    kind?: 'note' | 'fact'
  }): Promise<AiReformatOutcome> {
    try {
      if (this.vault.status().state !== 'ready') throw new AiClientError('vault-unavailable')
      const view = this.checkReady()
      const context = await this.noteContext(input.projectId)
      const prompts = buildReformatPrompt({
        title: input.title,
        bodyMarkdown: input.bodyMarkdown,
        context,
        kind: input.kind,
      })
      const credential = await this.resolveCredential(view)
      const answer = await callMessages({
        fetchImpl: this.fetchImpl,
        onUsage: (usage) => this.recordUsage('notes', view, usage),
        provider: view.provider,
        authMode: view.authMode,
        baseUrl: view.baseUrl,
        model: view.model,
        credential,
        system: appendWorkContext(prompts.system, await this.loadWorkContext()),
        user: prompts.user,
        maxTokens: 8192,
        jsonMode: true,
      })
      const raw = parseModelJson(answer, OP_REFORMAT)
      const markdown = resolveReformattedNote(raw, input.bodyMarkdown)
      if (!markdown) throw invalidOutput(OP_REFORMAT, raw)
      logger.info(`[IA] Note reformulée (${markdown.length} car.).`)
      return { ok: true, markdown }
    } catch (error) {
      return { ok: false, ...AiService.failureOf(error, OP_REFORMAT) }
    }
  }

  /** Contexte projet pour la reformulation : rien si la note n'est rattachée à aucun projet. */
  private async noteContext(projectId: string | null): Promise<NoteReformatContext> {
    const empty: NoteReformatContext = {
      projectName: null,
      projectCode: null,
      projectAliases: [],
      projectDescription: '',
      docTitles: [],
      openTaskTitles: [],
    }
    if (!projectId) return empty
    const [project, docs, tasks] = await Promise.all([
      this.vault.workspace('projectGet', { id: projectId }),
      this.vault.workspace('projectDocsList', { projectId }),
      this.vault.workspace('tasksList', { projectId, includeDone: false }),
    ])
    if (!project.ok) return empty
    return {
      projectName: project.value.name,
      projectCode: project.value.code,
      projectAliases: project.value.aliases,
      projectDescription: project.value.description,
      docTitles: docs.ok ? docs.value.map((doc) => doc.title) : [],
      openTaskTitles: tasks.ok ? tasks.value.map((task) => task.title) : [],
    }
  }

  async proposeProjectDocs(projectId: string, triggerHint?: string): Promise<AiDocProposalOutcome> {
    try {
      const view = this.checkReady()
      const [projectRes, docsRes, eventsRes, tasksRes, notesRes] = await Promise.all([
        this.vault.workspace('projectGet', { id: projectId }),
        this.vault.workspace('projectDocsList', { projectId }),
        this.vault.workspace('projectEventsList', { projectId }),
        this.vault.workspace('tasksList', { projectId, includeDone: true }),
        this.vault.workspace('notesList', { projectId }),
      ])

      const project = unwrap(projectRes)
      const existingPages = unwrap(docsRes)
      const recentEvents = unwrap(eventsRes)
      const tasks = unwrap(tasksRes)
      const notes = unwrap(notesRes)
      logger.info(
        `[IA] ${OP_DOCS} demandée pour ${project.name} : ${existingPages.length} page(s), ` +
          `${recentEvents.length} événement(s), ${tasks.length} tâche(s), ${notes.length} note(s)` +
          `${triggerHint ? ', avec contexte déclencheur' : ''}.`,
      )

      const prompts = buildProjectDocsPrompt({
        project: {
          id: project.id,
          name: project.name,
          code: project.code,
          description: project.description,
          status: project.status,
        },
        existingPages: existingPages.map((p) => ({
          id: p.id,
          parentId: p.parentId,
          title: p.title,
          bodyMarkdown: p.bodyMarkdown,
        })),
        recentEvents: recentEvents.map((e) => ({
          occurredAt: e.occurredAt,
          eventType: e.eventType,
          title: e.title,
          content: e.content,
        })),
        tasks: tasks.map((t) => ({
          title: t.title,
          columnStatus: t.columnStatus,
          priority: t.priority,
          dueDate: t.dueDate,
        })),
        notes: notes.map((n) => ({
          title: n.title,
          bodyMarkdown: n.bodyMarkdown,
        })),
        triggerHint,
      })

      const credential = await this.resolveCredential(view)
      const answer = await callMessages({
        fetchImpl: this.fetchImpl,
        onUsage: (usage) => this.recordUsage('docs', view, usage),
        provider: view.provider,
        authMode: view.authMode,
        baseUrl: view.baseUrl,
        model: view.model,
        credential,
        system: appendWorkContext(prompts.system, await this.loadWorkContext()),
        user: prompts.user,
        // Chaque opération porte le contenu complet d'une page : 4096 tokens tronquaient le JSON.
        maxTokens: CHAT_MAX_OUTPUT_TOKENS,
        timeoutMs: CHAT_TIMEOUT_MS,
        jsonMode: true,
      })

      const knownPageIds = new Set(existingPages.map((p) => p.id))
      const raw = parseModelJson(answer, OP_DOCS)
      const resolved = resolveProjectDocProposal(raw, knownPageIds)
      if (!resolved) throw invalidOutput(OP_DOCS, raw, describeProjectDocProposalIssues(raw))
      if (resolved.dropped > 0) {
        logger.warn(
          `[IA] ${OP_DOCS} : ${resolved.dropped} mise(s) à jour ignorée(s) (page_id inconnu).`,
        )
      }

      const proposal: AiDocProposal = {
        model: view.model,
        generatedAt: new Date().toISOString(),
        summary: resolved.summary,
        operations: resolved.operations,
      }

      unwrap(await this.vault.workspace('projectDocProposalSave', { projectId, proposal }))
      logger.info(
        `[IA] Proposition de documentation générée pour ${project.name} (${proposal.operations.length} opération(s)).`,
      )
      return { ok: true, proposal }
    } catch (error) {
      return { ok: false, ...AiService.failureOf(error, OP_DOCS) }
    }
  }
}
