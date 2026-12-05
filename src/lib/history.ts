import { absoluteToSeasonEpisode } from './progress'
import { localDayKey } from './showLogic'
import type { Item, MediaKind, ProgressEvent } from './types'
import { tr } from './i18n'

export type HistoryKind = 'finish' | 'progress' | 'rewatch'

export interface HistoryEntry {
  key: string
  kind: HistoryKind
  item: Item
  /** epoch ms */
  at: number
  /** local day, YYYY-MM-DD */
  day: string
  /** progress: positions before / after (units consumed = to − from) */
  from: number | null
  to: number | null
  /** finish: the date is a guess (nobody ever recorded when it was watched) */
  estimated: boolean
  /** finish: no date at all — listed in a section of its own, day is '' */
  undated: boolean
}

const RANK: Record<HistoryKind, number> = { finish: 0, rewatch: 1, progress: 2 }

/** this many imported films on one "watch day" can only be a bulk-rating evening */
const BULK_DAY = 5

const NOON_UTC = /T12:00:00\.000Z$/

/**
 * Films that carry no real watch date. New imports set `metadata.dateUnknown`;
 * older Letterboxd imports used the day a rating was logged, which shows up as
 * many films stamped noon-UTC on one day, and older no-date imports got the
 * import moment itself as their finish date.
 */
function undatedFilms(items: Item[]): Set<string> {
  const out = new Set<string>()
  const perDay = new Map<string, Item[]>()
  for (const i of items) {
    if (i.kind !== 'movie' || i.status !== 'done') continue
    if (i.metadata.dateUnknown && !i.finished_at) out.add(i.id)
    else if (i.finished_at && i.started_at === i.finished_at) {
      if (i.finished_at === i.created_at) out.add(i.id)
      else if (NOON_UTC.test(i.finished_at)) {
        const day = i.finished_at.slice(0, 10)
        perDay.set(day, [...(perDay.get(day) ?? []), i])
      }
    }
  }
  for (const list of perDay.values()) if (list.length >= BULK_DAY) for (const i of list) out.add(i.id)
  return out
}

/**
 * A reverse-chronological "what did I watch / read" list built from the
 * event log and the items themselves:
 *  - a finish row for every item that is done, dated by finished_at, else the
 *    moment it was set to done, else the day it was added (flagged estimated)
 *  - progress rows, merged per item and day ("S2 E3–E5"); films get no
 *    progress rows, their finish row says it all; undone steps cancel out
 *  - rewatch rows
 */
export function buildHistory(items: Item[], events: ProgressEvent[]): HistoryEntry[] {
  const live = items.filter((i) => !i.deleted_at)
  const eventsByItem = new Map<string, ProgressEvent[]>()
  const ids = new Set(live.map((i) => i.id))
  for (const e of events) {
    if (!ids.has(e.item_id)) continue
    const list = eventsByItem.get(e.item_id) ?? []
    list.push(e)
    eventsByItem.set(e.item_id, list)
  }

  const undated = undatedFilms(live)
  const out: HistoryEntry[] = []
  const entry = (
    over: Pick<HistoryEntry, 'key' | 'kind' | 'item' | 'at'> & Partial<HistoryEntry>,
  ): HistoryEntry => ({
    day: localDayKey(new Date(over.at).toISOString()),
    from: null,
    to: null,
    estimated: false,
    undated: false,
    ...over,
  })

  for (const item of live) {
    const evs = (eventsByItem.get(item.id) ?? []).sort((a, b) =>
      a.occurred_at.localeCompare(b.occurred_at),
    )

    if (item.kind !== 'movie') {
      const days = new Map<string, ProgressEvent[]>()
      for (const e of evs) {
        if (e.kind !== 'progress' || e.from_position == null || e.to_position == null) continue
        const day = localDayKey(e.occurred_at)
        const list = days.get(day) ?? []
        list.push(e)
        days.set(day, list)
      }
      for (const [day, list] of days) {
        const from = list[0].from_position!
        const to = list[list.length - 1].to_position!
        if (to <= from) continue // net zero — an undo, or a step back
        const at = Date.parse(list[list.length - 1].occurred_at)
        if (!Number.isFinite(at)) continue
        out.push(entry({ key: `progress:${item.id}:${day}`, kind: 'progress', item, at, day, from, to }))
      }
    }

    for (const e of evs) {
      if (e.kind !== 'rewatch') continue
      const at = Date.parse(e.occurred_at)
      if (Number.isFinite(at)) out.push(entry({ key: `rewatch:${e.id}`, kind: 'rewatch', item, at }))
    }

    if (item.status === 'done' && undated.has(item.id)) {
      out.push({
        key: `finish:${item.id}`,
        kind: 'finish',
        item,
        at: 0,
        day: '',
        from: null,
        to: null,
        estimated: true,
        undated: true,
      })
    } else if (item.status === 'done') {
      const doneEvent = [...evs].reverse().find((e) => e.kind === 'status' && e.note === 'done')
      const iso = item.finished_at ?? doneEvent?.occurred_at ?? item.created_at
      const at = Date.parse(iso)
      if (Number.isFinite(at)) {
        out.push(
          entry({
            key: `finish:${item.id}`,
            kind: 'finish',
            item,
            at,
            estimated: !item.finished_at,
          }),
        )
      }
    }
  }

  return out.sort((a, b) => b.at - a.at || RANK[a.kind] - RANK[b.kind] || a.item.title.localeCompare(b.item.title))
}

/** "S2 E3–E5 (3 Folgen)", "Kapitel 1190–1192", "Seiten 121–200" … */
export function describeProgress(item: Item, from: number, to: number): string {
  const first = from + 1
  const count = to - from

  switch (item.kind) {
    case 'book':
      return count === 1 ? tr(`Seite ${to}`, `Page ${to}`) : tr(`Seiten ${first}–${to}`, `Pages ${first}–${to}`)
    case 'manga':
      return count === 1 ? tr(`Kapitel ${to}`, `Chapter ${to}`) : tr(`Kapitel ${first}–${to}`, `Chapters ${first}–${to}`)
    case 'movie':
      return tr('Film gesehen', 'Watched the movie')
    default: {
      const a = item.metadata.absoluteNumbering ? null : absoluteToSeasonEpisode(item, first)
      const b = item.metadata.absoluteNumbering ? null : absoluteToSeasonEpisode(item, to)
      const many = tr(`${count} Folgen`, `${count} episodes`)
      if (!a || !b) return count === 1 ? tr(`Folge ${to}`, `Episode ${to}`) : tr(`Folge ${first}–${to} (${many})`, `Episodes ${first}–${to} (${many})`)
      if (count === 1) return `S${a.season} E${a.episode}`
      if (a.season === b.season) return `S${a.season} E${a.episode}–E${b.episode} (${many})`
      return `S${a.season} E${a.episode} – S${b.season} E${b.episode} (${many})`
    }
  }
}

export interface HistoryFilter {
  kind: MediaKind | 'all'
  query: string
  onlyFinished: boolean
  onlyRated: boolean
}

export function filterHistory(entries: HistoryEntry[], f: HistoryFilter): HistoryEntry[] {
  const q = f.query.trim().toLowerCase()
  return entries.filter((e) => {
    if (f.kind !== 'all' && e.item.kind !== f.kind) return false
    if (f.onlyFinished && e.kind !== 'finish') return false
    if (f.onlyRated && e.item.rating == null) return false
    if (q && !e.item.title.toLowerCase().includes(q)) return false
    return true
  })
}

/** Group a (sorted) list by local day, keeping order. */
export function groupByDay(entries: HistoryEntry[]): { day: string; entries: HistoryEntry[] }[] {
  const groups: { day: string; entries: HistoryEntry[] }[] = []
  for (const e of entries) {
    const last = groups[groups.length - 1]
    if (last && last.day === e.day) last.entries.push(e)
    else groups.push({ day: e.day, entries: [e] })
  }
  return groups
}
