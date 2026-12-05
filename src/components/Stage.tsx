import { useEffect, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'

/** how long one scene stays before the next fades in */
const SCENE_MS = 13_000
const FADE_MS = 2_000
/** each scene pushes towards another point, so the sequence does not repeat itself */
const ORIGINS = ['50% 32%', '32% 40%', '68% 36%', '50% 55%']

function Layer({ src, origin, onShown }: { src: string; origin: string; onShown?: () => void }) {
  const [ready, setReady] = useState(false)
  const show = () => {
    setReady(true)
    onShown?.()
  }
  return (
    <img
      src={src}
      alt=""
      loading="eager"
      decoding="async"
      // already cached pictures can be complete before onLoad is attached
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0 && !ready) show()
      }}
      onLoad={show}
      onError={() => setReady(false)}
      style={{ transformOrigin: origin }}
      className={ready ? 'is-ready' : undefined}
    />
  )
}

const stillness = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** One picture, or several that dissolve into each other. */
function Backdrop({ scenes }: { scenes: string[] }) {
  const [step, setStep] = useState(0)
  const [previous, setPrevious] = useState<number | null>(null)
  const [onScreen, setOnScreen] = useState(true)
  const probe = useRef<HTMLSpanElement>(null)
  const count = scenes.length

  // nothing moves or loads for a picture that has been scrolled away
  useEffect(() => {
    const stage = probe.current?.parentElement
    if (!stage || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => {
      setOnScreen(e.isIntersecting)
      stage.classList.toggle('is-offscreen', !e.isIntersecting)
    })
    io.observe(stage)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (count < 2 || !onScreen || stillness()) return
    let cancelled = false
    let t: ReturnType<typeof setTimeout>
    const advance = () => {
      if (document.visibilityState !== 'visible') {
        t = setTimeout(advance, SCENE_MS) // try again later
        return
      }
      // only change once the next picture has arrived
      const next = new Image()
      next.src = scenes[(step + 1) % count]
      next.decode().then(
        () => {
          if (cancelled) return
          setPrevious(step)
          setStep(step + 1)
        },
        () => !cancelled && setStep(step + 1),
      )
    }
    t = setTimeout(advance, SCENE_MS)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [step, count, scenes, onScreen])

  useEffect(() => {
    if (previous == null) return
    const t = setTimeout(() => setPrevious(null), FADE_MS + 200)
    return () => clearTimeout(t)
  }, [previous])

  // keyed by step so a layer keeps moving while the next one fades in over it
  const layers = previous == null ? [step] : [previous, step]
  return (
    <>
      <span ref={probe} hidden />
      {layers.map((s) => (
        <Layer key={`${s}:${scenes[s % count]}`} src={scenes[s % count]} origin={ORIGINS[s % ORIGINS.length]} />
      ))}
    </>
  )
}

/**
 * A cinematic backdrop stage: the image bleeds behind `children` and fades
 * into the page background. Falls back to a tinted gradient when no backdrop.
 */
export function Stage({
  backdrop,
  scenes,
  accent,
  className,
  children,
  minH = '18rem',
  wide,
}: {
  backdrop?: string | null
  /** further pictures to cycle through after the backdrop */
  scenes?: string[]
  accent?: string | null
  className?: string
  children: ReactNode
  minH?: string
  /** full-width stage: darken the side the text sits on */
  wide?: boolean
}) {
  const pictures = [...new Set([backdrop, ...(scenes ?? [])].filter((s): s is string => !!s))]
  return (
    <div
      className={clsx('stage scene-glow flex flex-col justify-end', wide && 'stage-wide', className)}
      style={
        {
          minHeight: minH,
          ...(accent ? { ['--scene-accent' as string]: accent } : {}),
        } as React.CSSProperties
      }
    >
      <div className="stage-bg" aria-hidden>
        {pictures.length ? (
          // keyed: another title starts its own sequence
          <Backdrop key={pictures[0]} scenes={pictures} />
        ) : (
          <div
            className="h-full w-full"
            style={{
              background: accent
                ? `radial-gradient(120% 90% at 50% -10%, ${accent}, transparent 60%)`
                : 'linear-gradient(180deg,var(--color-surface-2),var(--color-bg))',
            }}
          />
        )}
      </div>
      {children}
    </div>
  )
}
