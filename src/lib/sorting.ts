import type { Item } from './types'
import { tr } from './i18n'

export type LibrarySort = 'title' | 'finished' | 'added' | 'rating'

export const SORT_OPTIONS: { key: LibrarySort; label: string }[] = [
  { key: 'title', label: 'A–Z' },
  { key: 'finished', label: tr('Zuletzt abgeschlossen', 'Recently finished') },
  { key: 'added', label: tr('Zuletzt hinzugefügt', 'Recently added') },
  { key: 'rating', label: tr('Beste Bewertung', 'Best rated') },
]

const byTitle = (a: Item, b: Item) => a.sort_title.localeCompare(b.sort_title)

/**
 * When something counts as "finished" for sorting: its finish date, or — for a
 * done item that never got one ("Schon fertig" at add time) — the day it was
 * added. Anything not done sorts last.
 */
export function finishedKey(
  item: Pick<Item, 'finished_at' | 'status' | 'created_at' | 'metadata'>,
): string {
  if (!item.finished_at && item.metadata?.dateUnknown) return ''
  return item.finished_at ?? (item.status === 'done' ? item.created_at : '')
}

export function sortItems(items: Item[], sort: LibrarySort): Item[] {
  const list = [...items]
  switch (sort) {
    case 'finished':
      return list.sort(
        (a, b) => finishedKey(b).localeCompare(finishedKey(a)) || byTitle(a, b),
      )
    case 'added':
      return list.sort((a, b) => b.created_at.localeCompare(a.created_at) || byTitle(a, b))
    case 'rating':
      return list.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || byTitle(a, b))
    default:
      return list.sort(byTitle)
  }
}
