import { Check } from 'lucide-react'
import { PALETTE } from '@shared/workspace/palette'
import { cx } from '../../lib/cx'

const COLOR_NAMES: Record<string, string> = {
  '#dd2a80': 'Rose néon',
  '#e5690c': 'Couchant',
  '#0e9b8f': 'Lagon',
  '#dca81c': 'Or',
  '#7a40da': 'Violet',
  '#cc272e': 'Corail',
  '#0977cb': 'Océan',
  '#278733': 'Palmier',
}

export function ColorPicker({
  value,
  onChange,
  label = 'Couleur',
}: {
  value: string
  onChange: (color: string) => void
  label?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {PALETTE.map((color) => {
        const selected = value.toLowerCase() === color.toLowerCase()
        const name = COLOR_NAMES[color] ?? color
        return (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={name}
            title={name}
            onClick={() => onChange(color)}
            className={cx(
              'flex size-7 items-center justify-center rounded-full border-2 transition-transform hover:scale-105',
              selected ? 'border-fg ring-2 ring-[var(--tk-glow)]' : 'border-transparent',
            )}
            style={{ backgroundColor: color }}
          >
            {selected ? <Check size={14} aria-hidden className="text-white" /> : null}
          </button>
        )
      })}
    </div>
  )
}
