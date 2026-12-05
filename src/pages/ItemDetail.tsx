import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Poster } from '../components/Poster'
import { Stage } from '../components/Stage'
import { TitleTreatment } from '../components/TitleTreatment'
import { StarRating } from '../components/StarRating'
import { QuickPositionSheet } from '../components/QuickPositionSheet'
import { AddToListSheet } from '../components/AddToListSheet'
import { useToast } from '../components/Toast'
import { useItem, useItemEvents } from '../hooks/useData'
import { useShow, useNextEpisode, usePosterAccent, useRelease } from '../hooks/useShow'
import {
  bumpProgress,
  setMetadata,
  setPosition,
  setRating,
  setStatus,
  softDelete,
  startRewatch,
} from '../lib/repo'
import { bumpFx, spoilerGuard } from '../lib/fx'
import { CastRow } from '../components/CastRow'
import { Icon } from '../components/Icon'
import { Trailer } from '../components/Trailer'
import { useExtras } from '../hooks/useShow'
import { morphBack } from '../lib/morph'
import { getWatchProviders, type Provider } from '../lib/tmdb'
import { nextActionLabel, positionLabel, progressFraction, realSeasons } from '../lib/progress'
import { KIND_LABEL } from '../lib/kinds'
import { nextRelease } from '../lib/releaseLogic'
import { recapEpisodes, hasTime } from '../lib/showLogic'
import type { ItemStatus } from '../lib/types'
import { tr, locale } from '../lib/i18n'

const STATUS_LABELS: Record<ItemStatus, string> = {
  watching: tr('Schaue', 'Watching'),
  planned: tr('Geplant', 'Planned'),
  paused: tr('Pausiert', 'Paused'),
  done: tr('Fertig', 'Done'),
  dropped: tr('Abgebrochen', 'Dropped'),
}

function relDays(iso: string | null): string | null {
  if (!iso) return null
  const d = Math.round((Date.parse(iso) - Date.now()) / 864e5)
  if (d === 0) return tr('heute', 'today')
  if (d === 1) return tr('morgen', 'tomorrow')
  if (d > 1) return tr(`in ${d} Tagen`, `in ${d} days`)
  if (d === -1) return tr('gestern', 'yesterday')
  return null
}

export function ItemDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const item = useItem(id)
  const events = useItemEvents(id)
  const show = useShow(item)
  const next = useNextEpisode(item)
  const release = useRelease(item)
  const accent = usePosterAccent(item)
  const extras = useExtras(item)
  const [trailerOpen, setTrailerOpen] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [providers, setProviders] = useState<Provider[]>([])
  const posterRef = useRef<HTMLDivElement>(null)

  const seasons = useMemo(() => (item ? realSeasons(item) : []), [item])

  useEffect(() => {
    if (item?.source === 'tmdb' && item.source_id) {
      getWatchProviders(item.source_id).then(setProviders).catch(() => {})
    } else {
      setProviders([])
    }
  }, [item?.source, item?.source_id])

  if (item === undefined) {
    return (
      <div role="status" aria-label={tr('Lädt…', 'Loading…')} className="space-y-4">
        <div className="skeleton h-[clamp(23rem,58vh,40rem)] !rounded-none" />
        <div className="mx-auto max-w-6xl space-y-3 px-4 lg:px-8">
          <div className="skeleton h-20" />
          <div className="skeleton h-40" />
        </div>
      </div>
    )
  }
  if (!item) {
    return (
      <div className="p-8 text-center text-muted">
        {tr('Nicht gefunden.', 'Not found.')}{' '}
        <button className="text-accent" onClick={() => navigate('/')}>
          {tr('Zur Startseite', 'Back to home')}
        </button>
      </div>
    )
  }

  const frac = progressFraction(item)
  const isEpisodic = item.kind === 'series' || item.kind === 'anime'

  const nextRel = release ? nextRelease(item, release) : null
  const recap =
    show && item.status !== 'planned' && item.current_position > 0
      ? recapEpisodes(item, show.episodes, 2)
      : []
  // how long since the user last actually watched something (drives auto-expand)
  const lastProgress = (events ?? []).find((e) => e.kind === 'progress' || e.kind === 'rewatch')
  const staleDays = lastProgress ? (Date.now() - Date.parse(lastProgress.occurred_at)) / 864e5 : 0
  const canToggleNumbering = isEpisodic && seasons.length > 0

  const seasonBlocks = seasons.reduce<{ season: (typeof seasons)[number]; start: number }[]>(
    (acc, s) => {
      const start = acc.length
        ? acc[acc.length - 1].start + acc[acc.length - 1].season.episodeCount
        : 0
      acc.push({ season: s, start })
      return acc
    },
    [],
  )

  async function bump() {
    if (busy) return
    setBusy(true)
    bumpFx()
    posterRef.current?.classList.remove('animate-punch')
    void posterRef.current?.offsetWidth
    posterRef.current?.classList.add('animate-punch')
    const prev = item!.current_position
    try {
      const updated = await bumpProgress(item!)
      toast.show(positionLabel(updated), {
        label: tr('Rückgängig', 'Undo'),
        run: () => void setPosition(updated, prev),
      })
    } finally {
      setBusy(false)
    }
  }

  const nextLabel =
    next?.name && !next.upcoming
      ? `${nextActionLabel(item)} · ${next.name}`
      : nextActionLabel(item)

  const goBack = () =>
    morphBack(item.id, () => {
      // opened directly (link, notification): there is nothing to go back to
      if (window.history.state?.idx > 0) void navigate(-1)
      else void navigate('/')
    })
  const rise = (i: number) => ({ ['--i' as string]: i }) as React.CSSProperties

  return (
    <div
      className="pb-28 lg:pb-10"
      style={accent ? ({ ['--scene-accent' as string]: accent } as React.CSSProperties) : undefined}
    >
      <Stage
        wide
        backdrop={item.backdrop_url}
        scenes={extras?.scenes}
        accent={accent}
        minH="clamp(23rem, 58vh, 40rem)"
        className="px-4 pb-5 pt-16 lg:px-8 lg:pb-8 lg:pt-20"
      >
        <button
          onClick={goBack}
          aria-label={tr('Zurück', 'Back')}
          className="absolute left-3 grid h-10 w-10 place-items-center rounded-full bg-black/55 transition-colors hover:bg-black/75 lg:left-5"
          style={{ top: 'max(1rem, env(safe-area-inset-top))' }}
        >
          <Icon name="back" size={20} />
        </button>

        <div className="mx-auto w-full max-w-[68rem]">
        <div className="flex items-end gap-4 lg:gap-7">
          <div ref={posterRef} data-hero={item.id}>
            <Poster
              url={item.poster_url}
              title={item.title}
              kind={item.kind}
              className="h-40 w-28 shrink-0 shadow-2xl sm:h-48 sm:w-32 lg:h-64 lg:w-44 lg:rounded-xl"
            />
          </div>
          <div className="min-w-0 flex-1 pb-1">
            <div className="rise" style={rise(0)}>
              <TitleTreatment logo={item.metadata.logo_url} title={item.title} maxH="clamp(4.5rem, 12vh, 8rem)" />
            </div>
            <div className="rise" style={rise(1)}>
            {item.metadata.tagline && (
              <p className="mt-1.5 line-clamp-2 text-sm italic text-white/75 lg:mt-3 lg:text-base">
                {item.metadata.tagline}
              </p>
            )}
            <p className="mt-1.5 text-sm text-white/65">
              {item.metadata.year ?? '—'} · {KIND_LABEL[item.kind]}
              {show?.status === 'Ended' ? ` · ${tr('abgeschlossen', 'ended')}` : ''}
              {item.metadata.rewatches
                ? ` · ${item.metadata.rewatches}× ${tr('erneut', 'again')}`
                : ''}
            </p>
            {providers.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {providers.slice(0, 5).map((p) =>
                  p.logo ? (
                    <img
                      key={p.name}
                      src={p.logo}
                      alt={p.name}
                      title={p.name}
                      className="h-6 w-6 rounded-md"
                    />
                  ) : (
                    <span key={p.name} className="text-xs text-white/70">
                      {p.name}
                    </span>
                  ),
                )}
              </div>
            )}
            </div>
          </div>
        </div>

        <div className="rise lg:max-w-2xl" style={rise(2)}>
        <p className="mt-4 text-sm font-medium lg:mt-6">{positionLabel(item)}</p>
        {frac != null && (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{ width: `${Math.round(frac * 100)}%`, background: 'var(--scene-accent)' }}
            />
          </div>
        )}

        </div>

        {/* phones: the main action gets a row of its own */}
        <div className="rise mt-4 flex flex-wrap gap-2 sm:flex-nowrap lg:max-w-2xl" style={rise(3)}>
          {item.status === 'done' && !(isEpisodic && frac != null && frac < 1) ? (
            <button
              onClick={() => void startRewatch(item)}
              className="flex min-w-0 flex-1 basis-full items-center justify-center gap-2 rounded-xl py-3 font-semibold text-white shadow-lg transition-[filter,transform] hover:brightness-110 active:scale-[0.98] sm:basis-0"
              style={{ background: 'var(--scene-accent)' }}
            >
              <Icon name="refresh" />
              {isEpisodic
                ? tr('Neu schauen', 'Rewatch')
                : item.kind === 'book' || item.kind === 'manga'
                  ? tr('Neu lesen', 'Read again')
                  : tr('Erneut ansehen', 'Watch again')}
            </button>
          ) : (
            <button
              onClick={() => void bump()}
              disabled={busy}
              className="flex min-w-0 flex-1 basis-full items-center justify-center gap-2 rounded-xl px-3 py-3 font-semibold text-white shadow-lg transition-[filter,transform] hover:brightness-110 active:scale-[0.98] disabled:opacity-50 sm:basis-0"
              style={{ background: 'var(--scene-accent)' }}
            >
              <Icon name="play" />
              <span className="truncate">{nextLabel}</span>
            </button>
          )}
          {extras?.trailer && (
            <button
              onClick={() => setTrailerOpen(true)}
              aria-label="Trailer"
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/20 bg-black/50 px-3 py-3 font-medium transition-colors hover:bg-white/10 sm:flex-none sm:px-4"
            >
              <Icon name="playCircle" size={20} />
              <span>Trailer</span>
            </button>
          )}
          <button
            onClick={() => setQuickOpen(true)}
            className="flex-1 rounded-xl border border-white/20 bg-black/50 px-3 py-3 font-medium transition-colors hover:bg-white/10 sm:flex-none sm:px-4"
          >
            {tr('Position', 'Position')}
          </button>
          {isEpisodic && item.backdrop_url && (
            <button
              onClick={() => navigate(`/watch/${item.id}`)}
              aria-label={tr('Kino-Modus', 'Cinema mode')}
              className="grid place-items-center rounded-xl border border-white/20 bg-black/50 px-3 py-3 transition-colors hover:bg-white/10"
            >
              <Icon name="expand" size={20} />
            </button>
          )}
        </div>
        </div>
      </Stage>

      <div className="mx-auto max-w-6xl px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-10 lg:px-8">
        {/* main */}
        <div className="mt-6 min-w-0">
          {next && (next.still || next.airDate) && (
            <div className="mb-6 flex gap-3 rounded-card border border-border bg-surface p-3">
              {next.still && (
                <img
                  src={next.still}
                  alt=""
                  className="h-20 w-32 shrink-0 rounded-md object-cover"
                />
              )}
              <div className="flex min-w-0 flex-col justify-center">
                <span className="text-xs uppercase tracking-wide text-muted">
                  {next.upcoming ? tr('Als Nächstes', 'Up next') : tr('Weiter', 'Continue')}
                </span>
                <span className="truncate font-medium">
                  S{next.season} E{next.number}
                  {next.name ? ` – ${next.name}` : ''}
                </span>
                <span className="text-xs text-muted">
                  {next.runtime ? `${next.runtime} ${tr('Min', 'min')}` : ''}
                  {next.upcoming && relDays(next.airDate)
                    ? `${next.runtime ? ' · ' : ''}${relDays(next.airDate)}`
                    : ''}
                </span>
              </div>
            </div>
          )}

          {nextRel && <ReleaseCard item={item} rel={nextRel} />}

          {recap.length > 0 && <Recap episodes={recap} stale={staleDays >= 14} />}

          {item.metadata.overview && (
            <p className="rise max-w-prose text-sm leading-relaxed text-muted lg:text-[15px]" style={rise(0)}>
              {item.metadata.overview}
            </p>
          )}

          {extras && <CastRow cast={extras.cast} />}

          {isEpisodic && seasons.length > 0 && !item.metadata.absoluteNumbering && (
            <section className="mt-6">
              <h2 className="mb-2 text-sm font-semibold text-muted">{tr('Staffeln', 'Seasons')}</h2>
              <div className="space-y-4">
                {seasonBlocks.map(({ season, start }) => (
                  <SeasonBlock
                    key={season.number}
                    seasonNum={season.number}
                    seasonName={season.name}
                    count={season.episodeCount}
                    start={start}
                    position={item.current_position}
                    episodes={show?.episodes ?? []}
                    spoiler={spoilerGuard()}
                    onSet={(abs) => void setPosition(item, abs)}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="mt-6">
            <h2 className="mb-2 text-sm font-semibold text-muted">{tr('Verlauf', 'History')}</h2>
            <ul className="space-y-1.5 text-sm">
              {(events ?? []).slice(0, 40).map((e) => (
                <li key={e.id} className="flex justify-between text-muted">
                  <span>{describeEvent(e.kind, e.from_position, e.to_position)}</span>
                  <span className="tabular-nums">
                    {new Date(e.occurred_at).toLocaleDateString(locale(), {
                      day: '2-digit',
                      month: '2-digit',
                    })}
                  </span>
                </li>
              ))}
              {events && events.length === 0 && <li className="text-muted">{tr('Noch nichts.', 'Nothing yet.')}</li>}
            </ul>
          </section>
        </div>

        {/* aside */}
        <div className="mt-6 space-y-4 lg:mt-6">
          <div className="no-scrollbar flex gap-2 overflow-x-auto lg:flex-wrap">
            {(Object.keys(STATUS_LABELS) as ItemStatus[]).map((s) => (
              <button
                key={s}
                onClick={() => void setStatus(item, s)}
                className={
                  'shrink-0 rounded-full border px-3 py-1.5 text-sm ' +
                  (item.status === s
                    ? 'border-[var(--scene-accent)] bg-accent-soft text-text'
                    : 'border-border text-muted')
                }
              >
                {STATUS_LABELS[s]}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-card border border-border bg-surface p-4">
            <span className="text-sm text-muted">{tr('Bewertung', 'Rating')}</span>
            <StarRating value={item.rating} onChange={(v) => void setRating(item, v)} />
          </div>

          {canToggleNumbering && (
            <label className="flex items-center justify-between rounded-card border border-border bg-surface p-4 text-sm">
              <span>
                {tr('Absolute Nummerierung', 'Absolute numbering')}
                <span className="block text-xs text-muted">{tr('„Folge 137“ statt „S6 E12“', '“Episode 137” instead of “S6 E12”')}</span>
              </span>
              <input
                type="checkbox"
                checked={!!item.metadata.absoluteNumbering}
                onChange={(e) => void setMetadata(item, { absoluteNumbering: e.target.checked })}
                className="h-5 w-5 accent-[var(--color-accent)]"
              />
            </label>
          )}

          <button
            onClick={() => setListOpen(true)}
            className="w-full rounded-lg border border-border py-2.5 text-sm"
          >
            <Icon name="listPlus" className="mr-2" />
            {tr('Zu Liste hinzufügen', 'Add to a list')}
          </button>

          <button
            onClick={async () => {
              if (confirm(tr('Wirklich entfernen?', 'Really remove this title?'))) {
                await softDelete(item)
                navigate('/library')
              }
            }}
            className="w-full rounded-lg border border-danger/40 py-2.5 text-sm text-danger"
          >
            {tr('Entfernen', 'Remove')}
          </button>
        </div>
      </div>

      <QuickPositionSheet item={item} open={quickOpen} onClose={() => setQuickOpen(false)} />
      <AddToListSheet item={item} open={listOpen} onClose={() => setListOpen(false)} />
      {trailerOpen && extras?.trailer && (
        <Trailer videoKey={extras.trailer.key} title={item.title} onClose={() => setTrailerOpen(false)} />
      )}
    </div>
  )
}

/** Anime episode / manga chapter status from AniList / MangaDex. */
function ReleaseCard({
  item,
  rel,
}: {
  item: { kind: string }
  rel: NonNullable<ReturnType<typeof nextRelease>>
}) {
  const manga = item.kind === 'manga'
  const unit = manga ? tr('Kapitel', 'Chapter') : tr('Folge', 'Episode')
  const when = rel.at
    ? new Date(rel.at).toLocaleString(locale(), {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
        ...(hasTime(rel.at) ? { hour: '2-digit', minute: '2-digit' } : {}),
      })
    : null

  return (
    <div className="mb-6 rounded-card border border-border bg-surface p-3">
      <span className="text-xs uppercase tracking-wide text-muted">
        {rel.upcoming ? tr('Als Nächstes', 'Up next') : manga ? tr('Zum Weiterlesen', 'Ready to read') : tr('Jetzt verfügbar', 'Available now')}
      </span>
      <div className="mt-0.5 font-medium">
        {unit} {rel.number}
        {rel.upcoming && when ? ` · ${when}` : ''}
        {rel.upcoming && relDays(rel.at) ? ` (${relDays(rel.at)})` : ''}
      </div>
      {rel.behind > 0 && (
        <div className="text-xs text-muted">
          {tr('Du bist', 'You are')} {rel.behind}{' '}
          {manga
            ? tr('Kapitel', rel.behind === 1 ? 'chapter' : 'chapters')
            : rel.behind === 1
              ? tr('Folge', 'episode')
              : tr('Folgen', 'episodes')}{' '}
          {tr('hinten.', 'behind.')}
        </div>
      )}
    </div>
  )
}

/** The last couple of episodes the user watched — a memory jog after a break. */
function Recap({
  episodes,
  stale,
}: {
  episodes: { season: number; number: number; name: string; overview: string }[]
  stale: boolean
}) {
  const [open, setOpen] = useState(stale)
  return (
    <div className="mb-6 rounded-card border border-border bg-surface">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-3 py-2.5 text-left"
      >
        <span className="text-sm font-medium">{tr('Was bisher geschah', 'Previously on')}</span>
        <Icon name={open ? 'up' : 'down'} className="text-muted" />
      </button>
      {open && (
        <div className="space-y-3 border-t border-border px-3 py-3">
          {episodes.map((e) => (
            <div key={`${e.season}-${e.number}`}>
              <div className="text-xs font-semibold text-muted">
                S{e.season} E{e.number}
                {e.name ? ` · ${e.name}` : ''}
              </div>
              <p className="mt-0.5 text-sm leading-relaxed text-muted">{e.overview}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function SeasonBlock({
  seasonNum,
  seasonName,
  count,
  start,
  position,
  episodes,
  spoiler,
  onSet,
}: {
  seasonNum: number
  seasonName: string
  count: number
  start: number
  position: number
  episodes: { season: number; number: number; name: string; runtime: number | null; still: string | null }[]
  spoiler: boolean
  onSet: (abs: number) => void
}) {
  const rich = episodes.filter((e) => e.season === seasonNum)
  const useRich = rich.length >= count - 1 && rich.length > 0
  const [revealed, setRevealed] = useState<Set<number>>(new Set())

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-sm font-medium">{seasonName}</span>
        <button className="text-xs text-[var(--scene-accent)]" onClick={() => onSet(start + count)}>
          {tr('Staffel fertig', 'Mark season done')}
        </button>
      </div>

      {useRich ? (
        <div className="space-y-1.5">
          {Array.from({ length: count }, (_, i) => i + 1).map((ep) => {
            const abs = start + ep
            const watched = position >= abs
            const meta = rich.find((e) => e.number === ep)
            const hidden = spoiler && !watched && !revealed.has(ep)
            return (
              <button
                key={ep}
                onClick={() => onSet(watched ? abs - 1 : abs)}
                className={
                  'flex w-full items-center gap-3 rounded-lg border p-1.5 text-left ' +
                  (watched ? 'border-[var(--scene-accent)] bg-accent-soft' : 'border-border')
                }
              >
                <div className="relative h-11 w-20 shrink-0 overflow-hidden rounded bg-surface-2">
                  {meta?.still && (
                    <img
                      src={meta.still}
                      alt=""
                      loading="lazy"
                      className={
                        'h-full w-full object-cover transition ' +
                        (hidden ? 'blur-md brightness-50' : watched ? '' : 'opacity-70')
                      }
                    />
                  )}
                  <span className="absolute bottom-0.5 left-1 text-[10px] font-bold tabular-nums drop-shadow">
                    {ep}
                  </span>
                </div>
                <span className="min-w-0 flex-1 truncate text-xs">
                  {hidden ? tr(`Folge ${ep}`, `Episode ${ep}`) : (meta?.name ?? tr(`Folge ${ep}`, `Episode ${ep}`))}
                </span>
                {hidden ? (
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation()
                      setRevealed((s) => new Set(s).add(ep))
                    }}
                    className="pr-1 text-xs text-muted"
                  >
                    <Icon name="eye" size={16} />
                  </span>
                ) : (
                  watched && <Icon name="check" size={16} className="mr-1 text-[var(--scene-accent)]" />
                )}
              </button>
            )
          })}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: count }, (_, i) => i + 1).map((ep) => {
            const abs = start + ep
            const watched = position >= abs
            return (
              <button
                key={ep}
                onClick={() => onSet(watched ? abs - 1 : abs)}
                className={
                  'h-8 w-8 rounded-md text-xs tabular-nums ' +
                  (watched ? 'bg-[var(--scene-accent)] text-white' : 'border border-border text-muted')
                }
              >
                {ep}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function describeEvent(kind: string, from: number | null, to: number | null): string {
  switch (kind) {
    case 'add':
      return tr('Hinzugefügt', 'Added')
    case 'status':
      return tr('Status geändert', 'Status changed')
    case 'rating':
      return to ? tr(`Bewertet: ${(to / 2).toFixed(1)}★`, `Rated: ${(to / 2).toFixed(1)}★`) : tr('Bewertung entfernt', 'Rating removed')
    case 'progress':
      return tr(`Fortschritt ${from ?? 0} → ${to ?? 0}`, `Progress ${from ?? 0} → ${to ?? 0}`)
    case 'rewatch':
      return tr('Neuer Durchlauf gestartet', 'Started over')
    case 'note':
      return tr('Notiz', 'Note')
    default:
      return kind
  }
}
