import { useState } from 'react'
import { tr } from '../lib/i18n'
import type { CastMember } from '../lib/types'
import { Icon } from './Icon'

export function CastRow({ cast }: { cast: CastMember[] }) {
  if (!cast.length) return null
  return (
    <section className="rise mt-6" style={{ ['--i' as string]: 1 }}>
      <h2 className="mb-3 text-sm font-semibold text-muted">{tr('Besetzung', 'Cast')}</h2>
      <ul className="no-scrollbar edge-fade -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
        {cast.map((p) => (
          <li key={p.id} className="w-20 shrink-0 snap-start text-center">
            <Face url={p.photo} />
            <p className="mt-1.5 line-clamp-2 text-xs font-medium leading-tight">{p.name}</p>
            {p.role && <p className="mt-0.5 line-clamp-2 text-[11px] leading-tight text-muted">{p.role}</p>}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Face({ url }: { url: string | null }) {
  const [state, setState] = useState<'loading' | 'ok' | 'none'>(url ? 'loading' : 'none')
  return (
    <div className="mx-auto grid h-20 w-20 place-items-center overflow-hidden rounded-full bg-surface-2 ring-1 ring-white/10">
      {url && state !== 'none' ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          ref={(el) => {
            if (el?.complete && el.naturalWidth > 0 && state === 'loading') setState('ok')
          }}
          onLoad={() => setState('ok')}
          onError={() => setState('none')}
          className={'h-full w-full object-cover object-top transition-opacity duration-500 ' + (state === 'ok' ? 'opacity-100' : 'opacity-0')}
        />
      ) : (
        <Icon name="user" size={28} className="text-muted" />
      )}
    </div>
  )
}
