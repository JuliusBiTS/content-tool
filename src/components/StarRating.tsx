import { tr } from '../lib/i18n'
import { Icon } from './Icon'

interface Props {
  /** rating in half-star units: 1..10 (or null for unrated) */
  value: number | null
  onChange: (v: number | null) => void
  /** number of stars (max = 2 * this) */
  stars?: number
  size?: 'sm' | 'md'
}

export function StarRating({ value, onChange, stars = 5, size = 'md' }: Props) {
  const v = value ?? 0
  const px = size === 'sm' ? 20 : 28

  const pick = (half: number) => onChange(value === half ? null : half)

  return (
    <div className="flex items-center gap-2">
      <div className="flex gap-0.5 leading-none">
        {Array.from({ length: stars }, (_, i) => {
          const n = i + 1
          const fill = Math.max(0, Math.min(1, v / 2 - (n - 1)))
          return (
            <span key={n} className="relative inline-block" style={{ width: px, height: px }}>
              <Icon name="star" size={px} filled className="absolute inset-0 text-white/[0.17]" />
              <span className="absolute inset-0 overflow-hidden text-accent transition-[width] duration-200" style={{ width: `${fill * 100}%` }}>
                <Icon name="star" size={px} filled className="max-w-none drop-shadow-[0_0_6px_rgb(124_92_255/0.5)]" />
              </span>
              <button
                type="button"
                aria-label={tr(`${n - 0.5} Sterne`, `${n - 0.5} stars`)}
                onClick={() => pick(2 * n - 1)}
                className="absolute inset-y-0 left-0 w-1/2"
              />
              <button
                type="button"
                aria-label={tr(`${n} Sterne`, `${n} stars`)}
                onClick={() => pick(2 * n)}
                className="absolute inset-y-0 right-0 w-1/2"
              />
            </span>
          )
        })}
      </div>
      {value != null && (
        <span className="text-xs tabular-nums text-muted">{(value / 2).toFixed(1)}</span>
      )}
    </div>
  )
}
