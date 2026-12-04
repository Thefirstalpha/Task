import { BellRing, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import {
  describeRepeat,
  formatLocalDateTimeFr,
  localDateTimeOf,
  REMINDER_INTERVAL_LIMITS,
  REMINDER_REPEATS,
  type ReminderRepeat,
  type ScheduledReminder,
} from '@shared/scheduled-reminders'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useT } from '../../i18n'
import { useWorkspaceMutation, useWorkspaceQuery, workspaceErrorCode } from '../../lib/workspace'

const REPEAT_LABELS: Record<ReminderRepeat, string> = {
  none: 'Une seule fois',
  interval: 'À intervalle régulier',
  daily: 'Tous les jours',
  weekdays: 'Jours ouvrés (lun.-ven.)',
  weekly: 'Toutes les semaines',
}

const FIELD = 'h-9 rounded-md border border-border-strong bg-surface-2 px-2.5 text-sm text-fg'

/** Prochaine heure pleine, valeur par défaut d'un nouveau rappel. */
function nextFullHour(): string {
  const date = new Date()
  date.setMinutes(0, 0, 0)
  date.setHours(date.getHours() + 1)
  return localDateTimeOf(date)
}

/**
 * Rappels programmés (ADR-029) : à une heure précise ou répétés, créés ici ou par la bulle IA
 * (« rappelle-moi à 15 h… »). Les notifications sont émises par le processus principal.
 */
export function ScheduledRemindersCard() {
  const t = useT()
  const listQuery = useWorkspaceQuery('scheduledRemindersList', { includeInactive: true })
  const update = useWorkspaceMutation('scheduledReminderUpdate')
  const remove = useWorkspaceMutation('scheduledReminderDelete')
  const [formOpen, setFormOpen] = useState(false)

  const reminders = Array.isArray(listQuery.data) ? listQuery.data : []
  const active = reminders.filter((reminder) => reminder.active)
  // Rappels terminés : seuls les plus récents restent visibles.
  const finished = reminders.filter((reminder) => !reminder.active).slice(0, 5)

  return (
    <Card
      className="mt-5"
      title="Rappels programmés"
      subtitle="À une heure précise ou répétés. Demande-les aussi à l’IA : « rappelle-moi à 15 h de relancer Paul »."
      actions={
        <Button onClick={() => setFormOpen((open) => !open)} aria-expanded={formOpen}>
          <Plus size={14} aria-hidden />
          Nouveau rappel
        </Button>
      }
    >
      {formOpen ? <ReminderForm onDone={() => setFormOpen(false)} /> : null}

      {active.length === 0 && !formOpen ? (
        <p className="text-xs text-muted">Aucun rappel programmé.</p>
      ) : null}
      <ul className="grid gap-1.5">
        {active.map((reminder) => (
          <ReminderRow
            key={reminder.id}
            reminder={reminder}
            onToggle={() => void update.mutateAsync({ id: reminder.id, active: false })}
            onDelete={() => void remove.mutateAsync({ id: reminder.id })}
          />
        ))}
      </ul>

      {finished.length > 0 ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-muted">
            Terminés ou en pause ({finished.length})
          </summary>
          <ul className="mt-1.5 grid gap-1.5">
            {finished.map((reminder) => (
              <ReminderRow
                key={reminder.id}
                reminder={reminder}
                onToggle={() => void update.mutateAsync({ id: reminder.id, active: true })}
                onDelete={() => void remove.mutateAsync({ id: reminder.id })}
              />
            ))}
          </ul>
        </details>
      ) : null}
      {(update.error ?? remove.error) ? (
        <p role="alert" className="mt-2 text-xs text-danger">
          {t.errors[workspaceErrorCode(update.error ?? remove.error)]}
        </p>
      ) : null}
    </Card>
  )
}

function ReminderRow({
  reminder,
  onToggle,
  onDelete,
}: {
  reminder: ScheduledReminder
  onToggle: () => void
  onDelete: () => void
}) {
  const about = reminder.taskTitle ?? reminder.projectName
  return (
    <li className="flex items-start gap-2 rounded-md border border-border bg-surface-2 px-2.5 py-2 text-xs">
      <BellRing size={14} className="mt-0.5 shrink-0 text-pink" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-fg">{reminder.title}</p>
        <p className="text-fg-2">
          <span className="tk-tabular">{formatLocalDateTimeFr(reminder.nextAt)}</span> ·{' '}
          {describeRepeat(reminder.repeat, reminder.intervalMinutes)}
          {reminder.untilAt ? ` jusqu’au ${formatLocalDateTimeFr(reminder.untilAt)}` : ''}
          {reminder.origin === 'ai' ? ' · proposé par l’IA' : ''}
        </p>
        {reminder.message ? <p className="mt-0.5 text-muted">{reminder.message}</p> : null}
        {about ? <p className="mt-0.5 text-muted">À propos de : {about}</p> : null}
      </div>
      <Button
        variant="ghost"
        iconOnly
        aria-label={`${reminder.active ? 'Mettre en pause' : 'Réactiver'} « ${reminder.title} »`}
        onClick={onToggle}
      >
        {reminder.active ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}
      </Button>
      <Button
        variant="ghost"
        iconOnly
        aria-label={`Supprimer « ${reminder.title} »`}
        onClick={onDelete}
      >
        <Trash2 size={13} aria-hidden />
      </Button>
    </li>
  )
}

function ReminderForm({ onDone }: { onDone: () => void }) {
  const t = useT()
  const create = useWorkspaceMutation('scheduledReminderCreate')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [at, setAt] = useState(nextFullHour)
  const [repeat, setRepeat] = useState<ReminderRepeat>('none')
  const [interval, setIntervalMinutes] = useState(60)
  const [error, setError] = useState<string | null>(null)

  const intervalValid =
    repeat !== 'interval' ||
    (Number.isInteger(interval) &&
      interval >= REMINDER_INTERVAL_LIMITS.min &&
      interval <= REMINDER_INTERVAL_LIMITS.max)
  const canSubmit = title.trim() !== '' && at !== '' && intervalValid

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSubmit) return
    setError(null)
    try {
      await create.mutateAsync({
        title: title.trim(),
        message: message.trim(),
        at,
        repeat,
        intervalMinutes: repeat === 'interval' ? interval : null,
      })
      onDone()
    } catch (caught) {
      setError(t.errors[workspaceErrorCode(caught)])
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="mb-3 grid gap-2 rounded-md border border-border p-3"
    >
      <label className="grid gap-1 text-xs font-medium text-fg-2">
        Rappel
        <input
          className={FIELD}
          value={title}
          maxLength={200}
          placeholder="Ex. Relancer Paul sur le devis"
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className="grid gap-1 text-xs font-medium text-fg-2">
        Précisions (facultatif)
        <input
          className={FIELD}
          value={message}
          maxLength={2_000}
          onChange={(event) => setMessage(event.target.value)}
        />
      </label>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.8fr)]">
        <label className="grid min-w-0 gap-1 text-xs font-medium text-fg-2">
          Date et heure
          <input
            type="datetime-local"
            className={`${FIELD} w-full min-w-0`}
            value={at}
            onChange={(event) => setAt(event.target.value.slice(0, 16))}
          />
        </label>
        <label className="grid min-w-0 gap-1 text-xs font-medium text-fg-2">
          Répétition
          <select
            className={`${FIELD} w-full min-w-0`}
            value={repeat}
            onChange={(event) => setRepeat(event.target.value as ReminderRepeat)}
          >
            {REMINDER_REPEATS.map((kind) => (
              <option key={kind} value={kind}>
                {REPEAT_LABELS[kind]}
              </option>
            ))}
          </select>
        </label>
        {repeat === 'interval' ? (
          <label className="grid min-w-0 gap-1 text-xs font-medium text-fg-2">
            Toutes les (min)
            <input
              type="number"
              min={REMINDER_INTERVAL_LIMITS.min}
              max={REMINDER_INTERVAL_LIMITS.max}
              step={5}
              className={`${FIELD} w-full min-w-0`}
              value={interval}
              onChange={(event) => setIntervalMinutes(Number(event.target.value))}
            />
          </label>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" variant="primary" disabled={!canSubmit || create.isPending}>
          Programmer
        </Button>
      </div>
    </form>
  )
}
