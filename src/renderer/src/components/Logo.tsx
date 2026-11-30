import { useId } from 'react'
import { cx } from '../lib/cx'

/**
 * Emblème Task : le T de Task en grand, rempli d'un dégradé coucher de soleil et
 * traversé de bandes sombres façon horizon. Cohérent avec build/icon.svg.
 */
export function LogoMark({ size = 24, title }: { size?: number; title?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const fill = `tk-fill-${id}`
  const clip = `tk-clip-${id}`
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFD166" />
          <stop offset="0.45" stopColor="#FF7A3D" />
          <stop offset="0.8" stopColor="#FF3D8B" />
          <stop offset="1" stopColor="#B24BF3" />
        </linearGradient>
        <clipPath id={clip}>
          <path d="M12,9 L52,9 L52,21 L38,21 L38,56 L26,56 L26,21 L12,21 Z" />
        </clipPath>
      </defs>
      <rect width="64" height="64" rx="15" fill="#141414" />
      <g clipPath={`url(#${clip})`}>
        <rect x="8" y="4" width="48" height="56" fill={`url(#${fill})`} />
        <rect x="8" y="35.0" width="48" height="1.8" fill="#141414" />
        <rect x="8" y="39.2" width="48" height="2.4" fill="#141414" />
        <rect x="8" y="44.0" width="48" height="3.0" fill="#141414" />
        <rect x="8" y="49.4" width="48" height="3.4" fill="#141414" />
      </g>
    </svg>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cx('tk-display tk-gradient-text', className)}>Task</span>
}
