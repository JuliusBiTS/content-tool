/** How a list entry is shown to the current reader. */
import { getLang } from './i18n'
import type { Item, ListEntry, SearchResult } from './types'

/**
 * Entries are written by other people. Their poster is only loaded from the
 * known artwork hosts, so a crafted address cannot track whoever opens a list.
 */
const POSTER_HOSTS = ['image.tmdb.org', 's4.anilist.co', 'books.google.com', 'books.googleusercontent.com']

export function safePoster(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && POSTER_HOSTS.includes(u.hostname) ? u.href : null
  } catch {
    return null
  }
}

/** Title and poster in the reader's language: own library first, then the entry. */
export function entryDisplay(entry: ListEntry, mine?: Item): { title: string; poster: string | null } {
  const lang = getLang()
  if (mine && (mine.metadata.lang ?? 'de') === lang) {
    return { title: mine.title, poster: mine.poster_url ?? safePoster(entry.poster_url) }
  }
  const text = entry.texts?.[lang]
  return {
    title: String(text?.title || entry.title),
    poster: safePoster(text?.poster_url) ?? safePoster(entry.poster_url),
  }
}

/** Turn a list entry into something that can be added to one's own library. */
export function entryAsResult(entry: ListEntry, mine?: Item): SearchResult {
  const shown = entryDisplay(entry, mine)
  return {
    source: entry.source,
    source_id: entry.source_id ?? '',
    kind: entry.kind,
    title: shown.title,
    year: entry.year,
    poster_url: shown.poster,
    overview: null,
  }
}
