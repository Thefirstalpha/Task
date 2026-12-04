import type { AiChatOperation } from '@shared/ai/model'
import { formatPropertyValue } from '@shared/properties'
import { describeRepeat, formatLocalDateTimeFr } from '@shared/scheduled-reminders'

const PRIORITY_LABELS: Record<string, string> = {
  low: 'basse',
  medium: 'moyenne',
  high: 'haute',
  urgent: 'urgente',
}
const STATUS_LABELS: Record<string, string> = {
  todo: 'À faire',
  in_progress: 'En cours',
  waiting: 'En attente',
}

type UpdateTaskOperation = Extract<AiChatOperation, { kind: 'update_task' }>

function describeTaskChanges(op: UpdateTaskOperation): string {
  const changes: string[] = []
  if (op.title !== undefined) changes.push(`titre → « ${op.title} »`)
  if (op.priority !== undefined) changes.push(`priorité → ${PRIORITY_LABELS[op.priority]}`)
  if (op.columnStatus !== undefined) changes.push(`statut → ${STATUS_LABELS[op.columnStatus]}`)
  if (op.dueDate !== undefined) {
    changes.push(
      op.dueDate === null
        ? 'échéance effacée'
        : `échéance → ${op.dueDate}${op.dueTime ? ` ${op.dueTime}` : ''}`,
    )
  }
  if (op.description !== undefined) changes.push('description mise à jour')
  return changes.join(', ')
}

/** Libellé lisible d'une opération proposée par l'IA (bulle, post-actions). */
export function describeAiOperation(
  op: AiChatOperation,
  projectNames: ReadonlyMap<string, string>,
  taskNames: ReadonlyMap<string, string>,
  reminderNames: ReadonlyMap<string, string> = new Map(),
): string {
  switch (op.kind) {
    case 'add_project_event':
      return `Consigner sur « ${projectNames.get(op.projectId) ?? 'Projet'} » : ${op.title}`
    case 'complete_task':
      return `Terminer la tâche : « ${taskNames.get(op.taskId) ?? op.taskId} »`
    case 'create_task':
      return `Créer la tâche${op.projectId ? ` (${projectNames.get(op.projectId) ?? 'Projet'})` : ' (transverse)'} : « ${op.title} »`
    case 'create_note':
      return `Créer la note${op.projectId ? ` (${projectNames.get(op.projectId) ?? 'Projet'})` : ''} : « ${op.title} »`
    case 'create_doc_page':
      return `Créer la page de doc (${projectNames.get(op.projectId) ?? 'Projet'}) : « ${op.title} »`
    case 'update_doc_page':
      return `Mettre à jour la doc : « ${op.title} »`
    case 'update_task':
      return `Modifier la tâche « ${taskNames.get(op.taskId) ?? op.taskId} » : ${describeTaskChanges(op)}`
    case 'create_reminder': {
      const about = op.taskId ? ` (tâche « ${taskNames.get(op.taskId) ?? 'liée'} »)` : ''
      const until = op.untilAt ? `, jusqu'au ${formatLocalDateTimeFr(op.untilAt)}` : ''
      return `Programmer un rappel « ${op.title} »${about} : le ${formatLocalDateTimeFr(op.at)}, ${describeRepeat(op.repeat, op.intervalMinutes)}${until}`
    }
    case 'set_property': {
      const owner =
        op.entityKind === 'project'
          ? `projet « ${projectNames.get(op.entityId) ?? 'Projet'} »`
          : `tâche « ${taskNames.get(op.entityId) ?? op.entityId} »`
      const hidden = op.visibility === 'hidden' ? ' (métadonnée cachée)' : ''
      return `Propriété « ${op.key} » du ${owner} → ${formatPropertyValue(op.type, op.value)}${hidden}`
    }
    case 'delete_reminder':
      return `Supprimer le rappel « ${reminderNames.get(op.reminderId) ?? op.reminderId} »`
  }
}
