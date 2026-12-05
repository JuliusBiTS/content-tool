import { useMemo, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { useToast } from './Toast'
import { useAuth } from '../lib/auth'
import { readNetflixFile, type ParsedNetflix } from '../lib/import/netflix'
import {
  analyzeNetflix,
  runNetflixImport,
  type NetflixPlan,
  type NetflixResult,
} from '../lib/import/netflixImport'
import { tr, locale } from '../lib/i18n'

type Phase = 'pick' | 'profile' | 'analyzing' | 'review' | 'importing' | 'done'

const fmtDate = (d: string | null) =>
  d ? new Date(d + 'T12:00:00').toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—'

/** "S2 E4" for a running position, given the show's season sizes. */
function where(position: number, seasons: { number: number; episodeCount: number }[]): string {
  let rest = position
  for (const s of [...seasons].filter((x) => x.number > 0 && x.episodeCount > 0).sort((a, b) => a.number - b.number)) {
    if (rest <= s.episodeCount) return `S${s.number} E${rest}`
    rest -= s.episodeCount
  }
  return tr(`Folge ${position}`, `Episode ${position}`)
}

export function NetflixImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { userId } = useAuth()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)

  const [phase, setPhase] = useState<Phase>('pick')
  const [parsed, setParsed] = useState<ParsedNetflix | null>(null)
  const [profile, setProfile] = useState('')
  const [plan, setPlan] = useState<NetflixPlan | null>(null)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [result, setResult] = useState<NetflixResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [redate, setRedate] = useState(false)

  function reset() {
    setPhase('pick')
    setParsed(null)
    setProfile('')
    setPlan(null)
    setProgress({ done: 0, total: 0 })
    setResult(null)
    setError(null)
    setRedate(false)
  }

  async function analyze(p: ParsedNetflix, prof: string) {
    setPhase('analyzing')
    const rows = prof ? p.rows.filter((r) => r.profile === prof) : p.rows
    if (!rows.length) {
      setError(tr('Für dieses Profil wurden keine Einträge gefunden.', 'No entries found for this profile.'))
      setPhase(p.profiles.length > 1 ? 'profile' : 'pick')
      return
    }
    try {
      setPlan(await analyzeNetflix(rows, (done, total) => setProgress({ done, total })))
      setPhase('review')
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('Abgleich fehlgeschlagen', 'Matching failed'))
      setPhase('pick')
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    try {
      const p = await readNetflixFile(file, navigator.language.startsWith('en-US') ? 'MDY' : 'DMY')
      if (!p.rows.length) {
        setError(tr('Keine Einträge gefunden. Ist das die Netflix-Wiedergabeaktivität (CSV oder ZIP)?', 'No entries found. Is this your Netflix viewing activity (CSV or ZIP)?'))
        return
      }
      setParsed(p)
      if (p.profiles.length > 1) {
        // the profile with the most plays is the likely candidate
        const counts = new Map<string, number>()
        for (const r of p.rows) counts.set(r.profile ?? '', (counts.get(r.profile ?? '') ?? 0) + 1)
        setProfile([...counts.entries()].sort((a, b) => b[1] - a[1])[0][0])
        setPhase('profile')
      } else {
        void analyze(p, '')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Datei konnte nicht gelesen werden.', 'Could not read the file.'))
    }
  }

  async function start() {
    if (!plan || !userId) return
    setPhase('importing')
    setProgress({ done: 0, total: 0 })
    try {
      const r = await runNetflixImport(plan, {
        userId,
        redate,
        onProgress: (done, total) => setProgress({ done, total }),
      })
      setResult(r)
      setPhase('done')
      toast.show(
        tr(
          `${r.showsAdded + r.showsUpdated} Serien, ${r.moviesAdded} Filme übernommen`,
          `${r.showsAdded + r.showsUpdated} series, ${r.moviesAdded} movies imported`,
        ),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Import fehlgeschlagen', 'Import failed'))
      setPhase('review')
    }
  }

  const toggleShow = (i: number) =>
    setPlan((p) => p && { ...p, shows: p.shows.map((s, k) => (k === i ? { ...s, selected: !s.selected } : s)) })
  const toggleMovie = (i: number) =>
    setPlan((p) => p && { ...p, movies: p.movies.map((m, k) => (k === i ? { ...m, selected: !m.selected } : m)) })
  const setAll = (on: boolean) =>
    setPlan((p) => p && {
      ...p,
      shows: p.shows.map((s) => ({ ...s, selected: on })),
      movies: p.movies.map((m) => ({ ...m, selected: on })),
    })

  /** also pick everything that is already in the library, so its dates can be corrected */
  const toggleRedate = (on: boolean) => {
    setRedate(on)
    setPlan(
      (p) =>
        p && {
          ...p,
          shows: p.shows.map((s) =>
            s.existing && s.confident
              ? { ...s, selected: on || s.progress.position > s.existing.current_position }
              : s,
          ),
          movies: p.movies.map((m) =>
            m.existing && m.confident && m.watch.date ? { ...m, selected: on } : m,
          ),
        },
    )
  }

  const selected = useMemo(
    () => (plan ? plan.shows.filter((s) => s.selected).length + plan.movies.filter((m) => m.selected).length : 0),
    [plan],
  )
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0
  const busy = phase === 'analyzing' || phase === 'importing'

  return (
    <Sheet
      open={open}
      tall={phase === 'review'}
      title={tr('Aus Netflix importieren', 'Import from Netflix')}
      onClose={() => {
        if (busy) return
        onClose()
        setTimeout(reset, 200)
      }}
    >
      {phase === 'pick' && (
        <div className="space-y-4">
          <div className="rounded-card border border-border bg-surface-2 p-4 text-sm">
            <p className="mb-2 font-medium">{tr('So kommst du an die Datei', 'How to get the file')}</p>
            <ol className="list-decimal space-y-1 pl-5 text-muted">
              <li>
                {tr(
                  'Auf netflix.com im Browser (nicht in der App) einloggen → Profilbild → Konto',
                  'Sign in on netflix.com in a browser (not the app) → profile picture → Account',
                )}
              </li>
              <li>
                {tr(
                  'Unter „Profile & Jugendschutz“ dein Profil aufklappen → bei „Wiedergabeaktivität“ auf „Anzeigen“',
                  'Under “Profiles” open your profile → “Viewing activity” → “View”',
                )}
              </li>
              <li>
                {tr('Ganz nach unten scrollen → „Alle herunterladen“. Du bekommst', 'Scroll to the bottom → “Download all”. You get')}{' '}
                <code>NetflixViewingHistory.csv</code>
              </li>
            </ol>
            <p className="mt-3 text-xs text-muted">
              {tr(
                'Gründlichere Variante: Konto → „Persönliche Daten herunterladen“ (kommt per Mail, dauert Stunden bis Tage). Die ZIP kannst du direkt hier hochladen — sie enthält',
                'More thorough: Account → “Download your personal information” (arrives by e-mail after hours or days). You can upload that ZIP here directly — it contains',
              )}
              <code> CONTENT_INTERACTION/ViewingActivity.csv</code>.
            </p>
          </div>

          <button
            onClick={() => fileRef.current?.click()}
            className="w-full rounded-lg border border-dashed border-border py-6 text-sm text-muted"
          >
            {tr('Datei auswählen', 'Choose file')} (.csv / .zip)
          </button>
          <input ref={fileRef} type="file" accept=".csv,.zip,text/csv,application/zip" onChange={onFile} className="hidden" />
          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
      )}

      {phase === 'profile' && parsed && (
        <div className="space-y-4">
          <p className="text-sm text-muted">
            {tr('Die Datei enthält mehrere Profile. Welches soll importiert werden?', 'The file contains several profiles. Which one should be imported?')}
          </p>
          <div className="space-y-2">
            {parsed.profiles.map((p) => (
              <label key={p} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm">
                <input type="radio" name="profile" checked={profile === p} onChange={() => setProfile(p)} />
                {p}
                <span className="ml-auto text-xs text-muted">
                  {parsed.rows.filter((r) => r.profile === p).length} {tr('Einträge', 'entries')}
                </span>
              </label>
            ))}
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button
            onClick={() => void analyze(parsed, profile)}
            className="w-full rounded-lg bg-accent py-3 font-semibold text-white"
          >
            {tr('Weiter', 'Next')}
          </button>
        </div>
      )}

      {(phase === 'analyzing' || phase === 'importing') && (
        <div className="space-y-4 py-6 text-center">
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-sm text-muted">
            {phase === 'analyzing' ? tr('Abgleich mit TMDB', 'Matching with TMDB') : tr('Importiere', 'Importing')} · {progress.done} / {progress.total}
          </p>
          <p className="text-xs text-muted">{tr('Fenster offen lassen.', 'Keep this window open.')}</p>
        </div>
      )}

      {phase === 'review' && plan && (
        <div className="space-y-5 pb-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">
              {plan.shows.length} {tr('Serien', 'series')} · {plan.movies.length} {tr('Filme', 'movies')}
            </span>
            <span className="flex gap-3 text-accent">
              <button onClick={() => setAll(true)}>{tr('Alle', 'All')}</button>
              <button onClick={() => setAll(false)}>{tr('Keine', 'None')}</button>
            </span>
          </div>

          {(plan.shows.some((s) => s.existing) || plan.movies.some((m) => m.existing)) && (
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-surface-2 p-3 text-sm">
              <input
                type="checkbox"
                checked={redate}
                onChange={(e) => toggleRedate(e.target.checked)}
                className="mt-1"
              />
              <span>
                <span className="font-medium">{tr('Verlauf bereits vorhandener Titel neu datieren', 'Re-date the history of titles you already have')}</span>
                <span className="block text-xs text-muted">
                  {tr(
                    'Ersetzt die bisherigen Fortschritts-Einträge dieser Serien durch die echten Tage aus Netflix (z. B. wenn 40 Folgen an einem Tag stehen) und korrigiert das Datum schon vorhandener Filme. Eigener Fortschritt über die Netflix-Position hinaus bleibt.',
                    'Replaces the progress entries of these series with the real days from Netflix (for example when 40 episodes sit on one day) and fixes the date of movies you already have. Your own progress beyond the Netflix position is kept.',
                  )}
                </span>
              </span>
            </label>
          )}

          {plan.shows.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{tr('Serien', 'Series')}</h3>
              <ul className="space-y-1.5">
                {plan.shows.map((s, i) => (
                  <li key={s.match.source_id}>
                    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-2.5">
                      <input type="checkbox" checked={s.selected} onChange={() => toggleShow(i)} className="mt-1" />
                      <div className="min-w-0 flex-1 text-sm">
                        <div className="truncate font-medium">
                          {s.match.title}
                          {s.match.year ? ` (${s.match.year})` : ''}
                          {!s.confident && <span className="ml-2 text-xs text-danger">{tr('prüfen', 'check')}</span>}
                        </div>
                        <div className="text-xs text-muted">
                          {tr('bis', 'up to')} {where(s.progress.position, s.detail.seasons)}
                          {s.progress.estimated ? ` (${tr('geschätzt', 'estimated')})` : ''} · {s.watch.entries.length}{' '}
                          {tr('Folgen · zuletzt', 'episodes · last')}{' '}
                          {fmtDate(s.watch.lastDate)}
                        </div>
                        <div className="text-xs text-muted">
                          {s.existing
                            ? s.progress.position > s.existing.current_position
                              ? tr(
                                  `bereits in der Bibliothek – weiter bei ${where(s.existing.current_position, s.detail.seasons)}`,
                                  `already in your library – currently at ${where(s.existing.current_position, s.detail.seasons)}`,
                                )
                              : tr('bereits in der Bibliothek, kein neuer Fortschritt', 'already in your library, no new progress')
                            : s.status === 'done'
                              ? tr('wird als „Fertig“ angelegt', 'will be added as “Done”')
                              : s.status === 'paused'
                                ? tr('wird als „Pausiert“ angelegt', 'will be added as “Paused”')
                                : tr('wird als „Schaue“ angelegt', 'will be added as “Watching”')}
                        </div>
                        {s.watch.title !== s.match.title && (
                          <div className="truncate text-[11px] text-muted">Netflix: {s.watch.title}</div>
                        )}
                      </div>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {plan.movies.length > 0 && (
            <details>
              <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-muted">
                {tr('Filme', 'Movies')} ({plan.movies.filter((m) => m.selected).length} / {plan.movies.length})
              </summary>
              <ul className="mt-2 space-y-1.5">
                {plan.movies.map((m, i) => (
                  <li key={m.match.source_id + i}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-2.5 py-2 text-sm">
                      <input type="checkbox" checked={m.selected} onChange={() => toggleMovie(i)} />
                      <span className="min-w-0 flex-1 truncate">
                        {m.match.title}
                        {m.match.year ? ` (${m.match.year})` : ''}
                      </span>
                      <span className="shrink-0 text-xs text-muted">
                        {m.exists ? tr('schon da', 'already there') : !m.confident ? tr('prüfen', 'check') : fmtDate(m.watch.date)}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {plan.unmatched.length > 0 && (
            <details className="text-xs text-muted">
              <summary className="cursor-pointer">{tr('Nicht gefunden', 'Not found')} ({plan.unmatched.length})</summary>
              <p className="mt-1">{plan.unmatched.join(', ')}</p>
            </details>
          )}

          {error && <p className="text-sm text-danger">{error}</p>}
          <button
            onClick={() => void start()}
            disabled={selected === 0}
            className="sticky bottom-0 w-full rounded-lg bg-accent py-3 font-semibold text-white disabled:opacity-50"
          >
            {tr('Importieren', 'Import')}: {selected} {selected === 1 ? tr('Eintrag', 'entry') : tr('Einträge', 'entries')}
          </button>
        </div>
      )}

      {phase === 'done' && result && (
        <div className="space-y-4">
          <div className="rounded-card border border-border bg-surface-2 p-4 text-sm">
            <Row label={tr('Neue Serien', 'New series')} value={result.showsAdded} />
            <Row label={tr('Fortschritt aktualisiert', 'Progress updated')} value={result.showsUpdated} />
            <Row label={tr('Neue Filme', 'New movies')} value={result.moviesAdded} />
            {result.moviesRedated > 0 && <Row label={tr('Film-Daten korrigiert', 'Movie dates fixed')} value={result.moviesRedated} />}
            {result.failed.length > 0 && <Row label={tr('Fehlgeschlagen', 'Failed')} value={result.failed.length} />}
          </div>
          <p className="text-xs text-muted">
            {tr('Die Sehzeit und die Aktivität-Heatmap enthalten jetzt deine Netflix-Historie mit den echten Tagen.', 'Watch time and the activity map now include your Netflix history with the real days.')}
          </p>
          <button
            onClick={() => {
              onClose()
              setTimeout(reset, 200)
            }}
            className="w-full rounded-lg bg-accent py-3 font-semibold text-white"
          >
            {tr('Fertig', 'Done')}
          </button>
        </div>
      )}
    </Sheet>
  )
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between py-1">
      <span className="text-muted">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}
