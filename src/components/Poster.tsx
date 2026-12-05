import { useState } from 'react'
import clsx from 'clsx'
import { Icon, KIND_ICON } from './Icon'
import type { MediaKind } from '../lib/types'

interface Props {
  url: string | null
  title: string
  kind: MediaKind
  /** dominant colour for the loading placeholder */
  accent?: string | null
  className?: string
}

export function Poster({ url, title, kind, accent, className }: Props) {
  // remember which address has arrived, so a new one fades in again
  const [loaded, setLoaded] = useState<string | null>(null)
  const [broken, setBroken] = useState<string | null>(null)
  const show = !!url && broken !== url
  const ready = loaded === url

  return (
    <div
      data-poster
      className={clsx('relative shrink-0 overflow-hidden rounded-lg bg-surface-2 ring-1 ring-inset ring-white/5', className)}
      style={
        accent && !ready
          ? { background: `linear-gradient(160deg, ${accent}, var(--color-surface-2))` }
          : undefined
      }
    >
      {show ? (
        <img
          src={url}
          alt={title}
          loading="lazy"
          decoding="async"
          // a cached poster must be visible at once, or it cannot fly between pages
          ref={(el) => {
            if (el?.complete && el.naturalWidth > 0 && loaded !== url) setLoaded(url)
          }}
          onLoad={() => setLoaded(url)}
          onError={() => setBroken(url)}
          className={clsx('h-full w-full object-cover transition-opacity duration-500', ready ? 'opacity-100' : 'opacity-0')}
        />
      ) : (
        <div className="grid h-full w-full place-items-center bg-gradient-to-br from-white/[0.06] to-transparent text-muted">
          <Icon name={KIND_ICON[kind]} size="42%" className="max-h-9 max-w-9 opacity-70" />
        </div>
      )}
    </div>
  )
}
