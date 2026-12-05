import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useAllItems, useRecentEvents } from '../hooks/useData'
import { computeInsights, formatHours } from '../lib/stats'
import { tr } from '../lib/i18n'

export function Review() {
  const navigate = useNavigate()
  const items = useAllItems()
  const events = useRecentEvents(8000)
  const year = new Date().getFullYear()

  const data = useMemo(() => {
    const its = items ?? []
    const evs = (events ?? []).filter(
      (e) => new Date(e.occurred_at).getFullYear() === year,
    )
    const ins = computeInsights(its, evs)

    const finishedThisYear = its.filter(
      (i) => i.status === 'done' && i.finished_at?.startsWith(String(year)),
    )
    const topRated = [...finishedThisYear]
      .filter((i) => i.rating != null)
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))[0]

    // longest single-day burst
    let peak = 0
    for (const n of ins.counts.values()) peak = Math.max(peak, n)

    const busiestMonth = [...ins.monthly].sort((a, b) => b.minutes - a.minutes)[0]

    return {
      minutes: ins.minutesTotal,
      finished: finishedThisYear.length,
      topGenre: ins.genres[0]?.name ?? null,
      topCreator: ins.creators[0]?.name ?? null,
      topRated,
      peak,
      busiestMonth: busiestMonth?.minutes ? busiestMonth.label : null,
      streak: ins.streak,
    }
  }, [items, events, year])

  const slides: { big: string; label: string }[] = [
    { big: formatHours(data.minutes), label: tr(`hast du ${year} mit Schauen & Lesen verbracht`, `spent watching and reading in ${year}`) },
    { big: `${data.finished}`, label: tr('Titel abgeschlossen', 'titles finished') },
    ...(data.topGenre ? [{ big: data.topGenre, label: tr('dein meistgesehenes Genre', 'your most watched genre') }] : []),
    ...(data.topRated
      ? [{ big: data.topRated.title, label: `${tr('dein Favorit', 'your favourite')} – ${(data.topRated.rating! / 2).toFixed(1)}★` }]
      : []),
    ...(data.peak > 0 ? [{ big: `${data.peak}`, label: tr('an einem einzigen Tag – dein Rekord', 'in a single day – your record') }] : []),
    ...(data.topCreator ? [{ big: data.topCreator, label: tr('am häufigsten in deiner Liste', 'shows up most in your list') }] : []),
  ]

  async function share() {
    const genre = data.topGenre ? tr(`, meistes Genre: ${data.topGenre}`, `, top genre: ${data.topGenre}`) : ''
    const text = tr(
      `Mein ${year} auf MediaLog: ${formatHours(data.minutes)}, ${data.finished} Titel abgeschlossen${genre}.`,
      `My ${year} on MediaLog: ${formatHours(data.minutes)}, ${data.finished} titles finished${genre}.`,
    )
    try {
      if (navigator.share) await navigator.share({ text, title: `MediaLog ${year}` })
      else {
        await navigator.clipboard.writeText(text)
      }
    } catch {
      /* cancelled */
    }
  }

  return (
    <div className="min-h-dvh">
      <button
        onClick={() => navigate(-1)}
        className="fixed left-4 top-5 z-10 grid h-9 w-9 place-items-center rounded-full bg-black/40 text-lg backdrop-blur"
      >
        <Icon name="back" size={20} />
      </button>

      <div className="mx-auto max-w-md px-6 pb-24 pt-20">
        <p className="font-display text-sm uppercase tracking-widest text-accent">
          {tr('Rückblick', 'Year in review')} {year}
        </p>

        <div className="mt-6 space-y-10">
          {slides.map((s, i) => (
            <div key={i}>
              <div className="font-display text-4xl font-bold leading-tight sm:text-5xl">
                {s.big}
              </div>
              <p className="mt-1 text-muted">{s.label}</p>
            </div>
          ))}
        </div>

        <button
          onClick={() => void share()}
          className="mt-12 w-full rounded-lg bg-accent py-3 font-semibold text-white"
        >
          {tr('Teilen', 'Share')}
        </button>
      </div>
    </div>
  )
}
