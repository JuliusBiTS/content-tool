import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { markAiringSeen } from '../lib/airing'
import { refreshAll } from '../lib/refresh'
import { setPosition } from '../lib/repo'
import { bumpFx } from '../lib/fx'
import { Icon } from '../components/Icon'
import { useUpcoming } from '../hooks/useAiring'
import { useRefreshState } from '../hooks/useRefresh'
import { hasTime, localDayKey } from '../lib/showLogic'
import type { AiringEntry } from '../lib/shows'
import { tr, locale } from '../lib/i18n'

/** "S2 E5" for TMDB series, "Folge 1357" for anime, "Kapitel 1195" for manga. */
function unitLabel(e: AiringEntry): string {
  if (e.unit === 'chapter') return tr(`Kapitel ${e.episode.number}`, `Chapter ${e.episode.number}`)
  if (e.item.kind === 'anime' || e.item.metadata.absoluteNumbering)
    return tr(`Folge ${e.episode.number}`, `Episode ${e.episode.number}`)
  return `S${e.episode.season} E${e.episode.number}`
}

function statusText(e: AiringEntry, aired: boolean): string {
  if (e.unit === 'chapter') return e.watched ? tr('gelesen', 'read') : tr('erschienen', 'released')
  return e.watched ? tr('gesehen', 'watched') : aired ? tr('ausgestrahlt', 'aired') : tr('geplant', 'scheduled')
}

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })

function ago(ms: number | null): string {
  if (!ms) return tr('noch nie', 'never')
  const min = Math.round((Date.now() - ms) / 60000)
  if (min < 1) return tr('gerade eben', 'just now')
  if (min < 60) return tr(`vor ${min} Min`, `${min} min ago`)
  const h = Math.round(min / 60)
  if (h < 24) return tr(`vor ${h} Std`, `${h} h ago`)
  const d = Math.round(h / 24)
  return tr(`vor ${d} Tagen`, d === 1 ? '1 day ago' : `${d} days ago`)
}

function dayLabel(iso: string): string {
  const d = new Date(iso + 'T00:00:00')
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diff = Math.round((d.getTime() - today.getTime()) / 864e5)
  if (diff === 0) return tr('Heute', 'Today')
  if (diff === 1) return tr('Morgen', 'Tomorrow')
  if (diff === -1) return tr('Gestern', 'Yesterday')
  if (diff > 1 && diff < 7)
    return d.toLocaleDateString(locale(), { weekday: 'long' })
  return d.toLocaleDateString(locale(), { weekday: 'short', day: '2-digit', month: 'short' })
}

export function Upcoming() {
  const entries = useUpcoming()
  const refresh = useRefreshState()

  // Whatever is on screen counts as seen — including episodes that arrive
  // while the page is open after a background refresh.
  useEffect(() => {
    if (entries) void markAiringSeen()
  }, [entries])

  const groups = useMemo(() => {
    const map = new Map<string, AiringEntry[]>()
    for (const e of entries ?? []) {
      const day = localDayKey(e.airDate)
      const list = map.get(day)
      if (list) list.push(e)
      else map.set(day, [e])
    }
    return [...map.entries()]
  }, [entries])

  return (
    <div className="px-4 pb-28 pt-4 lg:px-8 lg:pb-10 lg:pt-8">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold lg:text-2xl">{tr('Diese Woche', 'This week')}</h1>
        <button
          onClick={() => void refreshAll({ force: true })}
          disabled={refresh.refreshing}
          className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm disabled:opacity-60"
        >
          <span className={refresh.refreshing ? 'inline-block animate-spin' : ''} aria-hidden>
            <Icon name="refresh" />
          </span>
          {refresh.refreshing ? tr('Prüfe…', 'Checking…') : tr('Aktualisieren', 'Refresh')}
        </button>
      </div>
      <p className="mb-5 text-sm text-muted">
        {tr('Neue Folgen & Kapitel · zuletzt geprüft', 'New episodes & chapters · last checked')} {ago(refresh.lastAt)}
        {refresh.error ? ` · ${tr('Fehler beim Prüfen', 'check failed')}` : ''}
      </p>

      {entries === null && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-20" />
          ))}
        </div>
      )}

      {entries?.length === 0 && (
        <div className="mt-16 text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-accent-soft text-accent">
            <Icon name="signal" size={30} />
          </div>
          <p className="mt-3 font-medium">{tr('Nichts angekündigt.', 'Nothing announced.')}</p>
          <p className="mt-1 text-sm text-muted">
            {tr('Für deine laufenden Serien sind gerade keine Folgen im Zeitraum.', 'No episodes of the shows you follow in this period.')}
          </p>
        </div>
      )}

      <div className="space-y-6">
        {groups.map(([day, rows]) => (
          <section key={day}>
            <h2 className="mb-2 text-sm font-semibold text-muted">{dayLabel(day)}</h2>
            <div className="space-y-2">
              {rows.map((e) => (
                <Row key={`${e.item.id}-${e.episode.season}-${e.episode.number}`} e={e} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function Row({ e }: { e: AiringEntry }) {
  const [busy, setBusy] = useState(false)
  const aired = Date.parse(e.airDate) <= Date.now()
  const canLog = aired && !e.watched && e.item.current_position + 1 === e.absolute

  return (
    <div className="flex gap-3 rounded-card border border-border bg-surface p-2.5">
      <Link to={`/item/${e.item.id}`} className="shrink-0">
        <div className="h-16 w-28 overflow-hidden rounded-md bg-surface-2">
          {e.episode.still ? (
            <img
              src={e.episode.still}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : e.item.poster_url ? (
            <img
              src={e.item.poster_url}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover opacity-80"
            />
          ) : null}
        </div>
      </Link>

      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <Link to={`/item/${e.item.id}`} className="truncate text-sm font-medium">
          {e.item.title}
        </Link>
        <div className="truncate text-xs text-muted">
          {unitLabel(e)}
          {e.episode.name ? ` · ${e.episode.name}` : ''}
        </div>
        <div className="mt-0.5 text-[11px] text-muted">
          {statusText(e, aired)}
          {hasTime(e.airDate) && !aired ? ` · ${timeOf(e.airDate)}` : ''}
        </div>
      </div>

      {canLog && (
        <button
          onClick={async () => {
            if (busy) return
            setBusy(true)
            bumpFx()
            try {
              await setPosition(e.item, e.absolute)
            } finally {
              setBusy(false)
            }
          }}
          className="my-auto shrink-0 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          <Icon name={e.unit === 'chapter' ? 'book' : 'play'} className="mr-1.5" />
          {e.unit === 'chapter' ? tr('Gelesen', 'Read') : tr('Gesehen', 'Watched')}
        </button>
      )}
    </div>
  )
}
