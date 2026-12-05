import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Stage } from './Stage'
import { Icon } from './Icon'
import { TitleTreatment } from './TitleTreatment'
import { useToast } from './Toast'
import { bumpProgress, setPosition } from '../lib/repo'
import { bumpFx } from '../lib/fx'
import { positionLabel, progressFraction, nextActionLabel } from '../lib/progress'
import { useNextEpisode, usePosterAccent } from '../hooks/useShow'
import type { Item } from '../lib/types'
import { tr } from '../lib/i18n'

export function HomeHero({ item, fresh = false }: { item: Item; fresh?: boolean }) {
  const navigate = useNavigate()
  const toast = useToast()
  const next = useNextEpisode(item)
  const accent = usePosterAccent(item)
  const [busy, setBusy] = useState(false)
  const barRef = useRef<HTMLDivElement>(null)

  const frac = progressFraction(item)
  const label = nextActionLabel(item)
  const sub =
    next?.name && !next.upcoming
      ? `${label} · ${next.name}`
      : positionLabel(item)

  async function bump(e: React.MouseEvent) {
    e.stopPropagation()
    if (busy) return
    setBusy(true)
    bumpFx()
    const prev = item.current_position
    try {
      const updated = await bumpProgress(item)
      toast.show(`${item.title}: ${positionLabel(updated)}`, {
        label: tr('Rückgängig', 'Undo'),
        run: () => void setPosition(updated, prev),
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Stage
      backdrop={item.backdrop_url}
      accent={accent}
      minH="clamp(17rem, 44vh, 28rem)"
      className="cursor-pointer overflow-hidden rounded-2xl px-4 pb-4 pt-10 ring-1 ring-white/10 lg:px-7 lg:pb-6"
    >
      <div onClick={() => void navigate(`/item/${item.id}`)} className="rise">
        <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-white/70">
          {tr('Weiterschauen', 'Continue watching')}
          {fresh && (
            <span
              className="rounded-full px-2 py-0.5 text-[10px] tracking-normal text-white"
              style={{ background: 'var(--scene-accent)' }}
            >
              {tr('Neu', 'New')}
            </span>
          )}
        </span>
        <div className="mt-1">
          <TitleTreatment logo={item.metadata.logo_url} title={item.title} maxH="3.5rem" />
        </div>
        <p className="mt-1.5 line-clamp-1 text-sm text-white/80">{sub}</p>

        {frac != null && (
          <div ref={barRef} className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{ width: `${Math.round(frac * 100)}%`, background: 'var(--scene-accent)' }}
            />
          </div>
        )}
      </div>

      <button
        onClick={bump}
        disabled={busy}
        className="mt-3 w-full rounded-lg py-3 font-semibold text-white shadow-lg active:scale-[0.98] disabled:opacity-50"
        style={{ background: 'var(--scene-accent)' }}
      >
        <Icon name="play" className="mr-2" />
        {label}
      </button>
    </Stage>
  )
}
