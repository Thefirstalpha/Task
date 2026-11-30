import type { TransverseTopicSummary } from '@shared/workspace/model'
import { cx } from '../../lib/cx'

interface TopicPickerProps {
  topics: readonly TransverseTopicSummary[]
  selectedIds: readonly string[]
  onChange: (nextIds: string[]) => void
  emptyLabel?: string
}

export function TopicPicker({
  topics,
  selectedIds,
  onChange,
  emptyLabel = 'Aucun axe transverse créé pour l’instant.',
}: TopicPickerProps) {
  const active = topics.filter((topic) => !topic.archived || selectedIds.includes(topic.id))
  if (active.length === 0) {
    return <p className="text-xs text-muted">{emptyLabel}</p>
  }

  const toggle = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id))
    } else {
      onChange([...selectedIds, id])
    }
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {active.map((topic) => {
        const checked = selectedIds.includes(topic.id)
        return (
          <button
            key={topic.id}
            type="button"
            aria-pressed={checked}
            onClick={() => toggle(topic.id)}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
              checked
                ? 'tk-frame text-fg'
                : 'border-border bg-surface-2 text-fg-2 hover:border-border-strong hover:text-fg',
            )}
          >
            <span
              aria-hidden
              className="size-2 rounded-full"
              style={{ backgroundColor: topic.color }}
            />
            {topic.name}
          </button>
        )
      })}
    </div>
  )
}
