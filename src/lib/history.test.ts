import { describe, expect, it } from 'vitest'
import { buildHistory, describeProgress, filterHistory, groupByDay } from './history'
import { finishedKey, sortItems } from './sorting'
import type { Item, ProgressEvent } from './types'

let n = 0
const item = (over: Partial<Item> = {}): Item =>
  ({
    id: 'i' + ++n,
    user_id: 'u',
    kind: 'series',
    title: 'Show',
    sort_title: 'show',
    poster_url: null,
    backdrop_url: null,
    source: 'tmdb',
    source_id: 'tv:1',
    status: 'watching',
    rating: null,
    current_position: 0,
    total_units: null,
    metadata: {},
    started_at: null,
    finished_at: null,
    created_at: '2026-11-01T12:00:00.000Z',
    updated_at: '2026-11-01T12:00:00.000Z',
    deleted_at: null,
    ...over,
  }) as Item

const ev = (itemId: string, over: Partial<ProgressEvent>): ProgressEvent =>
  ({
    id: 'e' + ++n,
    user_id: 'u',
    item_id: itemId,
    kind: 'progress',
    from_position: 0,
    to_position: 1,
    note: null,
    occurred_at: '2026-11-10T12:00:00.000Z',
    created_at: '2026-11-10T12:00:00.000Z',
    ...over,
  }) as ProgressEvent

const seasons = [
  { number: 1, name: 'S1', episodeCount: 8 },
  { number: 2, name: 'S2', episodeCount: 8 },
]

describe('buildHistory — finishes', () => {
  it('a film added as "Schon fertig" (no finish date) shows up at its add date, flagged estimated', () => {
    const film = item({ kind: 'movie', title: 'Dune', status: 'done', rating: 9, finished_at: null, created_at: '2026-11-20T12:00:00.000Z' })
    const h = buildHistory([film], [ev(film.id, { kind: 'add', from_position: null, to_position: null, occurred_at: '2026-11-20T12:00:01.000Z' })])
    expect(h).toHaveLength(1)
    expect(h[0]).toMatchObject({ kind: 'finish', estimated: true })
    expect(new Date(h[0].at).toISOString()).toBe('2026-11-20T12:00:00.000Z')
  })

  it('prefers the real finish date and is then not estimated', () => {
    const film = item({ kind: 'movie', status: 'done', finished_at: '2026-10-05T18:00:00.000Z' })
    const [e] = buildHistory([film], [])
    expect(e.estimated).toBe(false)
    expect(new Date(e.at).toISOString()).toBe('2026-10-05T18:00:00.000Z')
  })

  it('falls back to the moment it was set to done when there is no finish date', () => {
    const s = item({ status: 'done', finished_at: null })
    const h = buildHistory([s], [ev(s.id, { kind: 'status', note: 'done', from_position: null, to_position: null, occurred_at: '2026-11-15T09:00:00.000Z' })])
    expect(new Date(h[0].at).toISOString()).toBe('2026-11-15T09:00:00.000Z')
    expect(h[0].estimated).toBe(true)
  })

  it('does not list items that are not done, or deleted ones', () => {
    const a = item({ status: 'watching' })
    const b = item({ status: 'done', deleted_at: '2026-11-02T00:00:00.000Z', finished_at: '2026-11-01T12:00:00.000Z' })
    expect(buildHistory([a, b], [])).toEqual([])
  })
})

describe('buildHistory — progress', () => {
  it('merges one show\'s steps on the same day into a single range', () => {
    const s = item()
    const h = buildHistory(
      [s],
      [
        ev(s.id, { from_position: 2, to_position: 3, occurred_at: '2026-11-10T10:00:00.000Z' }),
        ev(s.id, { from_position: 3, to_position: 4, occurred_at: '2026-11-10T11:00:00.000Z' }),
        ev(s.id, { from_position: 4, to_position: 5, occurred_at: '2026-11-10T12:00:00.000Z' }),
      ],
    )
    expect(h).toHaveLength(1)
    expect(h[0]).toMatchObject({ kind: 'progress', from: 2, to: 5 })
  })

  it('keeps different days apart, newest first', () => {
    const s = item()
    const h = buildHistory(
      [s],
      [
        ev(s.id, { from_position: 0, to_position: 1, occurred_at: '2026-11-08T12:00:00.000Z' }),
        ev(s.id, { from_position: 1, to_position: 2, occurred_at: '2026-11-09T12:00:00.000Z' }),
      ],
    )
    expect(h.map((x) => x.to)).toEqual([2, 1])
  })

  it('ignores an undone step (net zero) and films get no progress rows', () => {
    const s = item()
    const undone = buildHistory([s], [
      ev(s.id, { from_position: 3, to_position: 4, occurred_at: '2026-11-10T10:00:00.000Z' }),
      ev(s.id, { from_position: 4, to_position: 3, occurred_at: '2026-11-10T10:00:05.000Z' }),
    ])
    expect(undone).toEqual([])

    const film = item({ kind: 'movie', status: 'planned' })
    expect(buildHistory([film], [ev(film.id, { from_position: 0, to_position: 1 })])).toEqual([])
  })

  it('records rewatches', () => {
    const s = item()
    const h = buildHistory([s], [ev(s.id, { kind: 'rewatch', from_position: 8, to_position: 0 })])
    expect(h[0].kind).toBe('rewatch')
  })

  it('puts the finish before the progress of the same moment', () => {
    const s = item({ status: 'done', finished_at: '2026-11-10T12:00:00.000Z' })
    const h = buildHistory([s], [ev(s.id, { from_position: 7, to_position: 8, occurred_at: '2026-11-10T12:00:00.000Z' })])
    expect(h.map((x) => x.kind)).toEqual(['finish', 'progress'])
  })
})

describe('describeProgress', () => {
  const series = item({ metadata: { seasons } })
  it('episodes inside one season / across seasons / a single one', () => {
    expect(describeProgress(series, 2, 5)).toBe('S1 E3–E5 (3 Folgen)')
    expect(describeProgress(series, 7, 10)).toBe('S1 E8 – S2 E2 (3 Folgen)')
    expect(describeProgress(series, 3, 4)).toBe('S1 E4')
  })
  it('anime / unknown seasons use plain episode numbers', () => {
    const anime = item({ kind: 'anime', metadata: { absoluteNumbering: true, seasons } })
    expect(describeProgress(anime, 1355, 1357)).toBe('Folge 1356–1357 (2 Folgen)')
    expect(describeProgress(item({ metadata: {} }), 4, 5)).toBe('Folge 5')
  })
  it('manga chapters and book pages', () => {
    expect(describeProgress(item({ kind: 'manga' }), 1189, 1192)).toBe('Kapitel 1190–1192')
    expect(describeProgress(item({ kind: 'manga' }), 1190, 1191)).toBe('Kapitel 1191')
    expect(describeProgress(item({ kind: 'book' }), 120, 200)).toBe('Seiten 121–200')
  })
})

describe('filterHistory / groupByDay', () => {
  const film = item({ kind: 'movie', title: 'Dune: Part Two', status: 'done', rating: 9, finished_at: '2026-11-20T12:00:00.000Z' })
  const show = item({ title: 'Severance', status: 'done', finished_at: '2026-11-18T12:00:00.000Z' })
  const hist = buildHistory([film, show], [ev(show.id, { from_position: 7, to_position: 8, occurred_at: '2026-11-18T12:00:00.000Z' })])
  const base = { kind: 'all' as const, query: '', onlyFinished: false, onlyRated: false }

  it('finds the film by a piece of its title, by type, and by "rated"', () => {
    expect(filterHistory(hist, { ...base, query: 'dune' }).map((e) => e.item.title)).toEqual(['Dune: Part Two'])
    expect(filterHistory(hist, { ...base, kind: 'movie' })).toHaveLength(1)
    expect(filterHistory(hist, { ...base, onlyRated: true }).map((e) => e.item.title)).toEqual(['Dune: Part Two'])
    expect(filterHistory(hist, { ...base, onlyFinished: true }).every((e) => e.kind === 'finish')).toBe(true)
  })

  it('groups consecutive rows by day', () => {
    const groups = groupByDay(hist)
    expect(groups.map((g) => g.entries.length)).toEqual([1, 2])
  })
})

describe('sortItems', () => {
  const a = item({ sort_title: 'alpha', status: 'done', finished_at: '2026-10-01T00:00:00.000Z', created_at: '2026-01-01T00:00:00.000Z', rating: 4 })
  const b = item({ sort_title: 'bravo', status: 'done', finished_at: null, created_at: '2026-11-20T00:00:00.000Z', rating: 9 })
  const c = item({ sort_title: 'charlie', status: 'watching', finished_at: null, created_at: '2026-12-01T00:00:00.000Z', rating: null })

  it('A–Z', () => expect(sortItems([c, b, a], 'title').map((x) => x.sort_title)).toEqual(['alpha', 'bravo', 'charlie']))

  it('recently finished: real date, else the add date for done items, not-done last', () => {
    expect(finishedKey(b)).toBe(b.created_at)
    expect(sortItems([a, b, c], 'finished').map((x) => x.sort_title)).toEqual(['bravo', 'alpha', 'charlie'])
  })

  it('recently added and best rated (unrated last)', () => {
    expect(sortItems([a, b, c], 'added').map((x) => x.sort_title)).toEqual(['charlie', 'bravo', 'alpha'])
    expect(sortItems([c, a, b], 'rating').map((x) => x.sort_title)).toEqual(['bravo', 'alpha', 'charlie'])
  })
})
