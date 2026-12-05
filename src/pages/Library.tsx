import { useState } from 'react'
import { ItemLink } from '../components/ItemLink'
import { LibraryTabs } from '../components/LibraryTabs'
import { Poster } from '../components/Poster'
import { useLibrary, type LibraryFilter } from '../hooks/useData'
import { useProgressive } from '../hooks/useProgressive'
import { positionLabel, progressFraction } from '../lib/progress'
import { SORT_OPTIONS, finishedKey, type LibrarySort } from '../lib/sorting'
import type { ItemStatus, MediaKind } from '../lib/types'
import { tr, locale } from '../lib/i18n'

const KINDS: { key: MediaKind | 'all'; label: string }[] = [
  { key: 'all', label: tr('Alle', 'All') },
  { key: 'series', label: tr('Serien', 'Series') },
  { key: 'movie', label: tr('Filme', 'Movies') },
  { key: 'anime', label: 'Anime' },
  { key: 'manga', label: 'Manga' },
  { key: 'book', label: tr('Bücher', 'Books') },
]

const STATUSES: { key: ItemStatus | 'all'; label: string }[] = [
  { key: 'all', label: tr('Alle', 'All') },
  { key: 'watching', label: tr('Aktiv', 'Active') },
  { key: 'planned', label: tr('Geplant', 'Planned') },
  { key: 'paused', label: tr('Pausiert', 'Paused') },
  { key: 'done', label: tr('Fertig', 'Done') },
  { key: 'dropped', label: tr('Abgebrochen', 'Dropped') },
]

const SORT_KEY = 'lib:sort'

function savedSort(): LibrarySort {
  try {
    const v = localStorage.getItem(SORT_KEY)
    if (SORT_OPTIONS.some((o) => o.key === v)) return v as LibrarySort
  } catch {
    /* ignore */
  }
  return 'title'
}

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: '2-digit' })

export function Library() {
  const [filter, setFilter] = useState<LibraryFilter>({
    kind: 'all',
    status: 'all',
    query: '',
    sort: savedSort(),
  })
  const items = useProgressive(useLibrary(filter))

  return (
    <div className="px-4 pb-28 pt-4 lg:px-8 lg:pb-10 lg:pt-8">
      <LibraryTabs />
      <h1 className="mb-4 text-xl font-bold lg:text-2xl">{tr('Bibliothek', 'Library')}</h1>

      <div className="mb-3 flex gap-2">
        <input
          value={filter.query}
          onChange={(e) => setFilter((f) => ({ ...f, query: e.target.value }))}
          placeholder={tr('Filtern…', 'Filter…')}
          className="min-w-0 flex-1 rounded-lg border border-border bg-surface-2 px-4 py-2.5 outline-none focus:border-accent"
        />
        <select
          aria-label={tr('Sortierung', 'Sort order')}
          value={filter.sort}
          onChange={(e) => {
            const sort = e.target.value as LibrarySort
            try {
              localStorage.setItem(SORT_KEY, sort)
            } catch {
              /* ignore */
            }
            setFilter((f) => ({ ...f, sort }))
          }}
          className="shrink-0 rounded-lg border border-border bg-surface-2 px-2 py-2.5 text-sm outline-none focus:border-accent"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
        {KINDS.map((k) => (
          <Chip
            key={k.key}
            active={filter.kind === k.key}
            onClick={() => setFilter((f) => ({ ...f, kind: k.key }))}
          >
            {k.label}
          </Chip>
        ))}
      </div>
      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
        {STATUSES.map((s) => (
          <Chip
            key={s.key}
            active={filter.status === s.key}
            onClick={() => setFilter((f) => ({ ...f, status: s.key }))}
          >
            {s.label}
          </Chip>
        ))}
      </div>

      {items === undefined ? (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="skeleton aspect-[2/3] !rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="mt-10 text-center text-sm text-muted">{tr('Keine Einträge.', 'No entries.')}</p>
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
          {items.map((item) => {
            const frac = progressFraction(item)
            return (
              <ItemLink key={item.id} id={item.id}>
                <div className="relative">
                  <Poster
                    url={item.poster_url}
                    title={item.title}
                    kind={item.kind}
                    className="aspect-[2/3] w-full"
                  />
                  {frac != null && (
                    <div className="absolute inset-x-1 bottom-1 h-1 overflow-hidden rounded-full bg-black/50">
                      <div
                        className="h-full bg-accent"
                        style={{ width: `${Math.round(frac * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
                <p className="mt-1 line-clamp-1 text-xs font-medium">{item.title}</p>
                <p className="line-clamp-1 text-[11px] text-muted">
                  {filter.sort === 'finished' && finishedKey(item)
                    ? fmtDay(finishedKey(item))
                    : positionLabel(item)}
                </p>
              </ItemLink>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={
        'shrink-0 rounded-full border px-3 py-1.5 text-sm ' +
        (active ? 'border-accent bg-accent-soft' : 'border-border text-muted')
      }
    >
      {children}
    </button>
  )
}
