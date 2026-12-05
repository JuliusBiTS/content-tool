import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LibraryTabs } from '../components/LibraryTabs'
import { Poster } from '../components/Poster'
import { Icon } from '../components/Icon'
import { ItemLink } from '../components/ItemLink'
import { useHistory } from '../hooks/useData'
import {
  describeProgress,
  filterHistory,
  groupByDay,
  type HistoryEntry,
  type HistoryFilter,
} from '../lib/history'
import { KIND_LABEL } from '../lib/kinds'
import { setFinishedAt } from '../lib/repo'
import { localDayKey } from '../lib/showLogic'
import type { MediaKind } from '../lib/types'
import { tr, locale } from '../lib/i18n'

const KINDS: { key: MediaKind | 'all'; label: string }[] = [
  { key: 'all', label: tr('Alle', 'All') },
  { key: 'movie', label: tr('Filme', 'Movies') },
  { key: 'series', label: tr('Serien', 'Series') },
  { key: 'anime', label: 'Anime' },
  { key: 'manga', label: 'Manga' },
  { key: 'book', label: tr('Bücher', 'Books') },
]

const PAGE_DAYS = 25

function dayLabel(day: string): string {
  if (!day) return tr('Ohne Datum', 'No date')
  const d = new Date(day + 'T12:00:00')
  const today = new Date()
  today.setHours(12, 0, 0, 0)
  const diff = Math.round((today.getTime() - d.getTime()) / 864e5)
  if (diff === 0) return tr('Heute', 'Today')
  if (diff === 1) return tr('Gestern', 'Yesterday')
  if (diff > 1 && diff < 7) return d.toLocaleDateString(locale(), { weekday: 'long' })
  return d.toLocaleDateString(locale(), {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' as const } : {}),
  })
}

const monthKey = (day: string) => day.slice(0, 7)
const monthLabel = (day: string) =>
  !day
    ? tr('Ohne Datum', 'No date')
    : new Date(day + 'T12:00:00').toLocaleDateString(locale(), { month: 'long', year: 'numeric' })

/** What happened, in words. */
function describe(e: HistoryEntry): string {
  const k = e.item.kind
  if (e.kind === 'rewatch') {
    return k === 'book' || k === 'manga' ? tr('Neu begonnen', 'Started rereading') : tr('Neu angefangen', 'Started rewatching')
  }
  if (e.kind === 'progress') return describeProgress(e.item, e.from ?? 0, e.to ?? 0)
  switch (k) {
    case 'movie':
      return tr('Film gesehen', 'Watched the movie')
    case 'book':
      return tr('Buch gelesen', 'Finished the book')
    case 'manga':
      return tr('Manga gelesen', 'Finished the manga')
    case 'anime':
      return tr('Anime abgeschlossen', 'Finished the anime')
    default:
      return tr('Serie abgeschlossen', 'Finished the series')
  }
}

const toIso = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, 12, 0, 0).toISOString()
}

export function History() {
  const entries = useHistory()
  const [filter, setFilter] = useState<HistoryFilter>({
    kind: 'all',
    query: '',
    onlyFinished: false,
    onlyRated: false,
  })
  const [visibleDays, setVisibleDays] = useState(PAGE_DAYS)

  const filtered = useMemo(() => filterHistory(entries ?? [], filter), [entries, filter])
  const groups = useMemo(() => groupByDay(filtered), [filtered])
  const shown = groups.slice(0, visibleDays)

  const perMonth = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of filtered) m.set(monthKey(e.day), (m.get(monthKey(e.day)) ?? 0) + 1)
    return m
  }, [filtered])

  const update = (patch: Partial<HistoryFilter>) => {
    setFilter((f) => ({ ...f, ...patch }))
    setVisibleDays(PAGE_DAYS)
  }

  return (
    <div className="px-4 pb-28 pt-4 lg:px-8 lg:pb-10 lg:pt-8">
      <LibraryTabs />
      <h1 className="mb-1 text-xl font-bold lg:text-2xl">{tr('Verlauf', 'History')}</h1>
      <p className="mb-4 text-sm text-muted">{tr('Was du zuletzt gesehen und gelesen hast.', 'What you watched and read recently.')}</p>

      <input
        value={filter.query}
        onChange={(e) => update({ query: e.target.value })}
        placeholder={tr('Im Verlauf suchen…', 'Search your history…')}
        className="mb-3 w-full rounded-lg border border-border bg-surface-2 px-4 py-2.5 outline-none focus:border-accent"
      />

      <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
        {KINDS.map((k) => (
          <Chip key={k.key} active={filter.kind === k.key} onClick={() => update({ kind: k.key })}>
            {k.label}
          </Chip>
        ))}
      </div>
      <div className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
        <Chip active={filter.onlyFinished} onClick={() => update({ onlyFinished: !filter.onlyFinished })}>
          {tr('Nur abgeschlossen', 'Finished only')}
        </Chip>
        <Chip active={filter.onlyRated} onClick={() => update({ onlyRated: !filter.onlyRated })}>
          {tr('Nur bewertet', 'Rated only')}
        </Chip>
      </div>

      {entries === undefined && (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-20" />
          ))}
        </div>
      )}

      {entries && filtered.length === 0 && (
        <p className="mt-12 text-center text-sm text-muted">
          {entries.length === 0 ? tr('Noch nichts im Verlauf.', 'Your history is empty.') : tr('Nichts gefunden.', 'Nothing found.')}
        </p>
      )}

      <div className="space-y-5">
        {shown.map((g, i) => {
          const newMonth = i === 0 || monthKey(shown[i - 1].day) !== monthKey(g.day)
          return (
            <section key={g.day}>
              {newMonth && (
                <h2 className="mb-3 mt-2 flex items-baseline justify-between border-b border-border pb-1.5 text-sm font-semibold">
                  {monthLabel(g.day)}
                  <span className="text-xs font-normal text-muted">
                    {perMonth.get(monthKey(g.day))}{' '}
                    {perMonth.get(monthKey(g.day)) === 1 ? tr('Eintrag', 'entry') : tr('Einträge', 'entries')}
                  </span>
                </h2>
              )}
              {g.day ? (
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  {dayLabel(g.day)}
                </h3>
              ) : (
                <p className="mb-2 text-xs text-muted">
                  {tr(
                    'Hier fehlt das Sehdatum (z. B. aus Letterboxd). Tipp auf „Datum setzen“, dann rutscht der Film an die richtige Stelle.',
                    'These have no watch date (for example from Letterboxd). Tap “Set date” and the movie moves to the right place.',
                  )}
                </p>
              )}
              <div className="space-y-2">
                {g.entries.map((e) => (
                  <Row key={e.key} e={e} />
                ))}
              </div>
            </section>
          )
        })}
      </div>

      {groups.length > visibleDays && (
        <button
          onClick={() => setVisibleDays((n) => n + PAGE_DAYS)}
          className="mt-6 w-full rounded-lg border border-border py-2.5 text-sm"
        >
          {tr('Ältere anzeigen', 'Show older')}
        </button>
      )}
    </div>
  )
}

function Row({ e }: { e: HistoryEntry }) {
  const [editing, setEditing] = useState(false)
  const { item } = e
  const today = localDayKey(new Date().toISOString())

  return (
    <div className="flex gap-3 rounded-card border border-border bg-surface p-2.5">
      <ItemLink id={item.id} className="shrink-0">
        <Poster
          url={item.poster_url}
          title={item.title}
          kind={item.kind}
          accent={item.metadata.accent}
          className="h-[4.5rem] w-12"
        />
      </ItemLink>

      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <Link to={`/item/${item.id}`} className="truncate text-sm font-medium">
          {item.title}
        </Link>
        <div className="truncate text-xs text-muted">
          {KIND_LABEL[item.kind]} · {describe(e)}
        </div>

        <div className="mt-0.5 flex items-center gap-3 text-[11px] text-muted">
          {e.kind === 'finish' && item.rating != null && (
            <span className="text-[var(--color-accent)]">
              <Icon name="star" filled className="mr-0.5" />
              {(item.rating / 2).toFixed(1)}
            </span>
          )}
          {e.kind === 'finish' &&
            (editing ? (
              <input
                type="date"
                autoFocus
                max={today}
                defaultValue={e.day || undefined}
                onChange={(ev) => {
                  if (ev.target.value) {
                    void setFinishedAt(item, toIso(ev.target.value))
                    setEditing(false)
                  }
                }}
                onBlur={() => setEditing(false)}
                className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-xs text-text"
              />
            ) : (
              <button onClick={() => setEditing(true)} className="underline decoration-dotted">
                {e.undated
                  ? tr('Datum setzen', 'Set date')
                  : e.estimated
                    ? tr('Datum geschätzt · ändern', 'Date estimated · change')
                    : tr('Datum ändern', 'Change date')}
              </button>
            ))}
        </div>
      </div>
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
