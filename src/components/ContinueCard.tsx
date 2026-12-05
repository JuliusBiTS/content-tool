import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Poster } from './Poster'
import { Icon } from './Icon'
import { morphToItem } from '../lib/morph'
import { QuickPositionSheet } from './QuickPositionSheet'
import { bumpProgress, setPosition } from '../lib/repo'
import { bumpFx } from '../lib/fx'
import { nextActionLabel, positionLabel, progressFraction } from '../lib/progress'
import { useNextEpisode, usePosterAccent } from '../hooks/useShow'
import { useToast } from './Toast'
import type { Item } from '../lib/types'
import { tr } from '../lib/i18n'

export function ContinueCard({ item, fresh = false }: { item: Item; fresh?: boolean }) {
  const navigate = useNavigate()
  const toast = useToast()
  const next = useNextEpisode(item)
  const accent = usePosterAccent(item)
  const [busy, setBusy] = useState(false)
  const [popKey, setPopKey] = useState(0)
  const [quickOpen, setQuickOpen] = useState(false)
  const posterRef = useRef<HTMLDivElement>(null)

  const frac = progressFraction(item)

  const actionLabel = nextActionLabel(item)
  const subLabel =
    next?.name && !next.upcoming ? `${actionLabel} · ${next.name}` : positionLabel(item)

  async function onBump() {
    if (busy) return
    setBusy(true)
    bumpFx()
    posterRef.current?.classList.remove('animate-punch')
    void posterRef.current?.offsetWidth
    posterRef.current?.classList.add('animate-punch')
    const prev = item.current_position
    try {
      const updated = await bumpProgress(item)
      setPopKey((k) => k + 1)
      toast.show(`${item.title}: ${positionLabel(updated)}`, {
        label: tr('Rückgängig', 'Undo'),
        run: () => void setPosition(updated, prev),
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div
        className="flex gap-3 rounded-card border border-border bg-surface p-3"
        style={accent ? ({ ['--scene-accent' as string]: accent } as React.CSSProperties) : undefined}
        data-item={item.id}
        onClick={(e) => morphToItem(e.currentTarget, item.id, () => void navigate(`/item/${item.id}`))}
        onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && morphToItem(e.currentTarget, item.id, () => void navigate(`/item/${item.id}`))}
        role="button"
        tabIndex={0}
      >
        <div ref={posterRef}>
          <Poster url={item.poster_url} title={item.title} kind={item.kind} className="h-24 w-16" />
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 leading-tight">
            <span className="truncate font-semibold">{item.title}</span>
            {fresh && (
              <span
                className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-white"
                style={{ background: 'var(--scene-accent)' }}
              >
                {tr('Neu', 'New')}
              </span>
            )}
          </div>
          <div
            key={popKey}
            className={'mt-0.5 truncate text-sm text-muted ' + (popKey ? 'inline-block animate-pop' : '')}
          >
            {subLabel}
          </div>

          {frac != null && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{ width: `${Math.round(frac * 100)}%`, background: 'var(--scene-accent)' }}
              />
            </div>
          )}

          <div className="mt-auto flex items-center gap-2 pt-2">
            <button
              onClick={(e) => {
                e.stopPropagation()
                void onBump()
              }}
              disabled={busy}
              className="flex min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2.5 text-sm font-semibold text-white transition-[filter,transform] hover:brightness-110 active:scale-[0.97] disabled:opacity-50"
              style={{ background: 'var(--scene-accent)' }}
            >
              <Icon name="play" />
              <span className="truncate">{actionLabel}</span>
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation()
                setQuickOpen(true)
              }}
              aria-label={tr('Genaue Position setzen', 'Set exact position')}
              className="rounded-lg border border-border px-3 py-2.5 text-sm text-muted active:scale-[0.97]"
            >
              <Icon name="more" size={18} />
            </button>
          </div>
        </div>
      </div>

      <QuickPositionSheet item={item} open={quickOpen} onClose={() => setQuickOpen(false)} />
    </>
  )
}
