import { useEffect, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { Poster } from './Poster'
import { Icon } from './Icon'
import { getLang, tr } from '../lib/i18n'
import { KIND_LABEL } from '../lib/kinds'
import { addEntry } from '../lib/listRepo'
import { runSearch } from '../lib/search'
import type { ListEntry, SearchResult } from '../lib/types'

/** Search for titles and put them on a list; stays open for adding several. */
export function ListSearchSheet({
  open,
  listId,
  userId,
  entries,
  onClose,
}: {
  open: boolean
  listId: string
  userId: string
  entries: ListEntry[]
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const reqId = useRef(0)

  useEffect(() => {
    if (!open) {
      setQ('')
      setResults([])
    }
  }, [open])

  useEffect(() => {
    const id = ++reqId.current
    if (!open || q.trim().length < 2) {
      setResults([])
      setLoading(false)
      return
    }
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const r = await runSearch(q, 'all')
        if (reqId.current === id) setResults(r)
      } finally {
        if (reqId.current === id) setLoading(false)
      }
    }, 350)
    return () => clearTimeout(t)
  }, [q, open])

  const isOn = (r: SearchResult) =>
    entries.some((e) => !e.watched_at && e.source === r.source && e.source_id === r.source_id)

  const add = (r: SearchResult | null) =>
    void addEntry(listId, userId, {
      kind: r?.kind ?? 'movie',
      title: r?.title ?? q.trim(),
      poster_url: r?.poster_url ?? null,
      source: r?.source ?? 'manual',
      source_id: r?.source_id ?? null,
      year: r?.year ?? null,
      lang: getLang(),
    })

  return (
    <Sheet open={open} onClose={onClose} title={tr('Zur Liste hinzufügen', 'Add to list')} tall>
      <div className="sticky top-0 -mx-5 bg-surface px-5 pb-3">
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={tr('Titel suchen…', 'Search titles…')}
          className="w-full rounded-lg border border-border bg-surface-2 px-4 py-3 text-base outline-none focus:border-accent"
        />
      </div>

      {loading && <p className="py-6 text-center text-sm text-muted">{tr('Suche…', 'Searching…')}</p>}

      {!loading && q.trim().length >= 2 && (
        <button onClick={() => add(null)} className="my-2 w-full rounded-lg border border-border py-2 text-sm">
          {tr(`„${q.trim()}“ ohne Treffer hinzufügen`, `Add “${q.trim()}” as plain text`)}
        </button>
      )}

      <ul className="space-y-2 py-2">
        {results.map((r) => (
          <li key={`${r.source}:${r.source_id}`} className="flex items-center gap-3 rounded-xl border border-border bg-surface-2 p-2">
            <Poster url={r.poster_url} title={r.title} kind={r.kind} className="h-16 w-11" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{r.title}</div>
              <div className="text-xs text-muted">
                {r.year ?? '—'} · {KIND_LABEL[r.kind]}
              </div>
            </div>
            {isOn(r) ? (
              <span className="px-2 text-sm text-muted">
                <Icon name="check" className="mr-1" />
                {tr('drauf', 'added')}
              </span>
            ) : (
              <button
                onClick={() => add(r)}
                aria-label={tr(`${r.title} hinzufügen`, `Add ${r.title}`)}
                className="grid h-9 w-9 place-items-center rounded-full bg-accent text-lg text-white"
              >
                <Icon name="plus" size={18} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
