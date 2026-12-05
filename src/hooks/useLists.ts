import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { addEntryText } from '../lib/listRepo'
import { byPosition, splitEntries } from '../lib/listOrder'
import { listsUnsupported } from '../lib/listSync'
import { db } from '../lib/db'
import { getLang } from '../lib/i18n'
import { mapWithConcurrency } from '../lib/import/pool'
import { runSync } from '../lib/sync'
import { callTmdb, responseLang, tmdbPoster, type TmdbLocalized } from '../lib/tmdb'
import type { Item, ListEntry, ListMember, SharedList } from '../lib/types'

export interface ListSummary {
  list: SharedList
  members: ListMember[]
  open: number
  posters: ListEntry[]
}

export function useLists(): ListSummary[] | undefined {
  return useLiveQuery(async () => {
    const [lists, members, entries] = await Promise.all([
      db.lists.toArray(),
      db.listMembers.toArray(),
      db.listEntries.toArray(),
    ])
    return lists
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((list) => {
        const open = entries.filter((e) => e.list_id === list.id && !e.watched_at).sort(byPosition)
        return {
          list,
          members: members.filter((m) => m.list_id === list.id),
          open: open.length,
          posters: open.slice(0, 4),
        }
      })
  })
}

export interface ListView {
  list: SharedList | null
  members: ListMember[]
  open: ListEntry[]
  watched: ListEntry[]
  /** the reader's own library entry for a list entry, if any */
  mine: Map<string, Item>
}

const mediaKey = (x: { source: string; source_id: string | null }) =>
  x.source_id ? `${x.source}:${x.source_id}` : null

export function useListView(id: string | undefined): ListView | undefined {
  return useLiveQuery(async () => {
    const list = id ? ((await db.lists.get(id)) ?? null) : null
    if (!list) return { list: null, members: [], open: [], watched: [], mine: new Map() }
    const [members, entries, items] = await Promise.all([
      db.listMembers.where('list_id').equals(list.id).toArray(),
      db.listEntries.where('list_id').equals(list.id).toArray(),
      db.items.toArray(),
    ])
    const library = new Map<string, Item>()
    for (const i of items) {
      const key = mediaKey(i)
      if (key && !i.deleted_at) library.set(key, i)
    }
    const mine = new Map<string, Item>()
    for (const e of entries) {
      const key = mediaKey(e)
      const item = key ? library.get(key) : undefined
      if (item) mine.set(e.id, item)
    }
    return { list, members, ...splitEntries(entries), mine }
  }, [id])
}

/** Keeps an open list current: the other person may be editing it right now. */
export function useListRefresh(everyMs = 15_000) {
  useEffect(() => {
    void runSync()
    const t = setInterval(() => document.visibilityState === 'visible' && void runSync(), everyMs)
    return () => clearInterval(t)
  }, [everyMs])
}

/** Titles added in the other language get their title and poster in ours. */
export function useEntryTexts(entries: ListEntry[]) {
  const lang = getLang()
  const missing = entries.filter(
    (e) => e.source === 'tmdb' && /^(tv|movie):\d+$/.test(e.source_id ?? '') && !e.texts?.[lang],
  )
  const key = missing.map((e) => e.id).join(',')
  useEffect(() => {
    if (!key) return
    void mapWithConcurrency(missing, 3, async (e) => {
      try {
        const [type, id] = e.source_id!.split(':')
        const data = await callTmdb<TmdbLocalized>({ mode: 'detail', type, id })
        const title = data.name || data.title
        if (!title || responseLang(data) !== lang) return
        await addEntryText(e.id, lang, { title, poster_url: tmdbPoster(data.poster_path ?? null) })
      } catch (err) {
        console.warn('[lists] title lookup failed', e.title, err)
      }
    })
  }, [key])
}

export const useListsUnsupported = () => useLiveQuery(() => listsUnsupported())
