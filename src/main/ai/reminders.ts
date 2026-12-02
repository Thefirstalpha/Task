/**
 * Rappels de tâches : prompt, validation de la réponse de l'IA et repli local.
 * L'IA choisit parmi des candidats déjà retenus par les règles dures et rédige le message.
 * Elle ne peut ni inventer une tâche, ni retirer une tâche critique, ni dépasser 3 rappels.
 */
import { z } from 'zod'
import type { ReminderCandidate } from '../reminders/reminder-rules'

export const MAX_REMINDER_ITEMS = 3

export const REMINDER_SYSTEM_PROMPT = `Tu rédiges des rappels courts pour l'utilisateur d'une application de tâches.
Tu reçois des tâches déjà jugées à rappeler (kind: critical = urgent et proche/en retard ; deadline-soon = échéance dans moins de 90 minutes ; routine = à surveiller).
Choisis au plus ${MAX_REMINDER_ITEMS} tâches à mettre en avant, les plus importantes d'abord, et écris pour chacune un message d'une phrase (160 caractères maximum), en français, directement utile (ce qu'il faut finir, pour quand).
Ne modifie aucun identifiant. Réponds uniquement avec un objet JSON, sans texte autour :
{"items":[{"task_id":"<id reçu>","message":"..."}]}`

export interface ReminderPromptInput {
  nowLabel: string
  candidates: readonly ReminderCandidate[]
}

/** Seuls titre, projet, priorité, échéance et « en attente de » sortent de l'application. */
export function buildReminderPrompt(input: ReminderPromptInput): { system: string; user: string } {
  const payload = {
    maintenant: input.nowLabel,
    taches: input.candidates.map((c) => ({
      task_id: c.id,
      titre: c.title,
      projet: c.projectName,
      priorite: c.priority,
      echeance: c.dueDate ? (c.dueTime ? `${c.dueDate} ${c.dueTime}` : c.dueDate) : null,
      minutes_avant_echeance: c.minutesUntilDue,
      en_retard: c.overdue,
      en_attente_de: c.waitingOn || null,
      kind: c.kind,
    })),
  }
  return { system: REMINDER_SYSTEM_PROMPT, user: JSON.stringify(payload) }
}

const rawReminderSchema = z.object({
  items: z
    .array(
      z.object({
        task_id: z.string(),
        message: z.string().trim().min(1).max(160),
      }),
    )
    .max(10),
})

export interface ReminderItem {
  taskId: string
  message: string
}

/** Valide la réponse de l'IA : ids connus uniquement, sans doublon, au plus 3 éléments. */
export function resolveReminderItems(
  raw: unknown,
  candidateIds: ReadonlySet<string>,
): ReminderItem[] | null {
  const parsed = rawReminderSchema.safeParse(raw)
  if (!parsed.success) return null
  const seen = new Set<string>()
  const items: ReminderItem[] = []
  for (const item of parsed.data.items) {
    if (!candidateIds.has(item.task_id) || seen.has(item.task_id)) continue
    seen.add(item.task_id)
    items.push({ taskId: item.task_id, message: item.message })
    if (items.length === MAX_REMINDER_ITEMS) break
  }
  return items.length > 0 ? items : null
}

/** Repli sans IA : les trois candidats les plus urgents, avec un message factuel. */
export function localReminderItems(candidates: readonly ReminderCandidate[]): ReminderItem[] {
  return candidates.slice(0, MAX_REMINDER_ITEMS).map((c) => ({
    taskId: c.id,
    message: c.dueTime
      ? `« ${c.title} » à finir avant ${c.dueTime}`
      : c.overdue
        ? `« ${c.title} » est en retard`
        : `« ${c.title} » à finir aujourd’hui`,
  }))
}
