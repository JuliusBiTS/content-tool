import { useEffect, useRef, useState } from 'react'
import { useItem } from '../hooks/useData'
import { usePosterAccent } from '../hooks/useShow'
import { finaleFacts, onFinished } from '../lib/finale'
import { haptic } from '../lib/fx'
import { tr } from '../lib/i18n'
import { setRating } from '../lib/repo'
import { Icon } from './Icon'
import { Poster } from './Poster'
import { StarRating } from './StarRating'
import { TitleTreatment } from './TitleTreatment'
import { useToast } from './Toast'

/** The quiet full-screen moment after finishing something. */
export function Finale() {
  const [id, setId] = useState<string | null>(null)
  useEffect(
    () =>
      onFinished((next) => {
        haptic(30)
        setId(next)
      }),
    [],
  )
  return id ? <Curtain key={id} id={id} onClose={() => setId(null)} /> : null
}

function Curtain({ id, onClose }: { id: string; onClose: () => void }) {
  const item = useItem(id)
  const toast = useToast()
  const close = useRef<HTMLButtonElement>(null)
  const accent = usePosterAccent(item)
  // undone while open (the toast sits above): nothing to celebrate any more
  const undone = !!item && item.status !== 'done'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = before
    }
  }, [onClose])

  useEffect(() => {
    if (undone) onClose()
  }, [undone, onClose])

  const ready = !!item
  useEffect(() => {
    if (ready) close.current?.focus({ preventScroll: true })
  }, [ready])

  if (!item || undone) return null
  const art = item.backdrop_url ?? item.poster_url

  async function share() {
    const text = tr(`Gerade beendet: ${item!.title}`, `Just finished: ${item!.title}`) +
      (item!.rating ? ` (${(item!.rating / 2).toFixed(1)}/5)` : '')
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        toast.show(tr('Kopiert', 'Copied'))
      }
    } catch {
      /* cancelled */
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr('Beendet', 'Finished')}
      className="finale fixed inset-0 z-[55] overflow-y-auto bg-bg"
      style={accent ? ({ ['--scene-accent' as string]: accent } as React.CSSProperties) : undefined}
    >
      {art && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
          <img src={art.replace('/w1280/', '/w300/')} alt="" className="finale-art" />
        </div>
      )}
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-bg/60 via-bg/80 to-bg" aria-hidden />

      {/* room below: the "undo" pop-up sits there */}
      <div className="relative mx-auto flex min-h-full max-w-md flex-col items-center justify-center px-6 pb-44 pt-10 text-center">
        <p className="rise text-[11px] font-semibold uppercase tracking-[0.35em] text-white/60" style={{ ['--i' as string]: 0 }}>
          {tr('Abspann', 'The end')}
        </p>
        <div className="rise mt-6" style={{ ['--i' as string]: 1 }}>
          <Poster url={item.poster_url} title={item.title} kind={item.kind} className="finale-poster h-52 w-[8.75rem] rounded-xl sm:h-60 sm:w-40" />
        </div>
        <div className="rise mt-6 flex justify-center" style={{ ['--i' as string]: 2 }}>
          <TitleTreatment logo={item.metadata.logo_url} title={item.title} maxH="4rem" className="mx-auto object-center" />
        </div>

        <dl className="rise mt-6 flex flex-wrap justify-center gap-x-8 gap-y-3" style={{ ['--i' as string]: 3 }}>
          {finaleFacts(item).map((f) => (
            <div key={f.label}>
              <dd className="font-display text-2xl font-bold tabular-nums">{f.value}</dd>
              <dt className="text-xs text-muted">{f.label}</dt>
            </div>
          ))}
        </dl>

        <div className="rise mt-8" style={{ ['--i' as string]: 4 }}>
          <p className="mb-2 text-sm text-muted">{tr('Wie war es?', 'How was it?')}</p>
          <div className="flex justify-center">
            <StarRating value={item.rating} onChange={(v) => void setRating(item, v)} />
          </div>
        </div>

        <div className="rise mt-9 flex w-full gap-2" style={{ ['--i' as string]: 5 }}>
          <button ref={close} onClick={onClose} className="flex-1 rounded-xl bg-white py-3 font-semibold !text-bg active:scale-[0.98]">
            {tr('Fertig', 'Done')}
          </button>
          <button onClick={() => void share()} aria-label={tr('Teilen', 'Share')} className="rounded-xl border border-white/20 bg-black/40 px-4">
            <Icon name="share" />
          </button>
        </div>
      </div>
    </div>
  )
}
