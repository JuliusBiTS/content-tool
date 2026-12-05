export type MediaKind = 'series' | 'movie' | 'anime' | 'book' | 'manga'

export type ItemStatus = 'watching' | 'done' | 'planned' | 'paused' | 'dropped'

export type MetaSource =
  | 'tmdb'
  | 'anilist'
  | 'openlibrary'
  | 'googlebooks'
  | 'manual'

/** A season/volume entry stored in item.metadata.seasons */
export interface SeasonMeta {
  /** season number (1-based). 0 = specials */
  number: number
  name: string
  episodeCount: number
}

export interface ItemMetadata {
  seasons?: SeasonMeta[]
  /** total across all seasons, for series/anime */
  overview?: string
  year?: number
  runtimeMinutes?: number
  /** anime / manga: prefer absolute counting in the UI */
  absoluteNumbering?: boolean
  /** freestanding title-treatment logo (transparent PNG) */
  logo_url?: string
  tagline?: string
  /** dominant colour sampled from the poster, "#rrggbb" */
  accent?: string
  /** genre names (TMDB / AniList) */
  genres?: string[]
  /** creators / authors / directors */
  creators?: string[]
  /** TMDB / AniList community score, 0–10 */
  externalRating?: number
  /** completed rewatches / rereads */
  rewatches?: number
  /** manga: MangaDex id, found once via the AniList link ('' = looked, no match) */
  mangadexId?: string
  /** manga: highest chapter released so far (MangaDex) */
  latestChapter?: number
  /** language of the stored TMDB texts; missing = German */
  lang?: 'de' | 'en'
  /** done, but nobody knows when (e.g. imported without a watch date) */
  dateUnknown?: boolean
}

/** One airing anime episode or released manga chapter. */
export interface ReleaseEntry {
  number: number
  /** ISO datetime */
  at: string
}

/**
 * Release data for anime (AniList airing schedule) and manga (MangaDex
 * chapters), cached per medium. Never synced.
 */
export interface ReleaseCache {
  /** "anime:<anilistId>" | "manga:<anilistId>" */
  key: string
  kind: 'anime' | 'manga'
  /** releasing | finished | upcoming | hiatus | cancelled */
  status: string | null
  entries: ReleaseEntry[]
  /** newest aired episode / released chapter */
  latest: number | null
  /** final episode / chapter count, once known */
  total: number | null
  /** manga: MangaDex uuid; '' when no match was found */
  externalId?: string
  fetchedAt: string
}

/** One episode, cached from TMDB (never synced). */
export interface EpisodeMeta {
  season: number
  number: number
  name: string
  overview: string
  airDate: string | null
  runtime: number | null
  still: string | null
}

/** Per-show TMDB cache: detail + all episodes. Keyed by numeric TMDB tv id. */
export interface ShowCache {
  tmdbId: number
  status: string | null
  /** "Returning Series" shows get refreshed more often */
  inProduction: boolean
  backdrop: string | null
  logo: string | null
  tagline: string | null
  nextAir: { season: number; number: number; name: string; airDate: string | null } | null
  lastAir?: { season: number; number: number; name: string; airDate: string | null } | null
  /** season sizes as TMDB currently reports them (real seasons only) */
  seasons?: SeasonMeta[]
  episodes: EpisodeMeta[]
  /** false = lightweight probe without an episode list */
  full?: boolean
  /** language of names and texts; missing = German */
  lang?: 'de' | 'en'
  fetchedAt: string
}

export interface Item {
  id: string
  user_id: string
  kind: MediaKind
  title: string
  sort_title: string
  poster_url: string | null
  backdrop_url: string | null
  source: MetaSource
  source_id: string | null
  status: ItemStatus
  /** half-star units, 1..10 (→ 0.5..5.0 stars); null = unrated */
  rating: number | null
  /** episodes watched (series/anime), minutes (movie), pages (book) */
  current_position: number
  /** total episodes / total minutes / total pages */
  total_units: number | null
  metadata: ItemMetadata
  started_at: string | null
  finished_at: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export type EventKind =
  | 'progress'
  | 'status'
  | 'rating'
  | 'add'
  | 'rewatch'
  | 'note'

export interface EpisodeNote {
  id: string
  user_id: string
  item_id: string
  season: number
  episode: number
  note: string | null
  rating: number | null
  updated_at: string
  created_at: string
}

export interface ProgressEvent {
  id: string
  user_id: string
  item_id: string
  kind: EventKind
  from_position: number | null
  to_position: number | null
  note: string | null
  occurred_at: string
  created_at: string
}

export interface CastMember {
  id: number
  name: string
  role: string
  photo: string | null
}

/** Trailer, cast and scene pictures of a TMDB title (derived, never synced). */
export interface ExtrasCache {
  /** "tv:123:de" */
  key: string
  trailer: { key: string; name: string } | null
  cast: CastMember[]
  scenes: string[]
  fetchedAt: string
}

/** A shared ("collaborative") list. */
export interface SharedList {
  id: string
  owner_id: string
  name: string
  created_at: string
  updated_at: string
}

export interface ListMember {
  list_id: string
  user_id: string
  name: string
  created_at: string
}

/** A title on a list: a snapshot, independent of anyone's library. */
export interface ListEntry {
  id: string
  list_id: string
  added_by: string | null
  kind: MediaKind
  title: string
  poster_url: string | null
  source: MetaSource
  source_id: string | null
  year: number | null
  texts: Partial<Record<'de' | 'en', { title: string; poster_url: string | null }>>
  position: number
  watched_at: string | null
  created_at: string
  updated_at: string
}

/** Local-only outbox row for offline-first writes */
export interface OutboxOp {
  id: string
  table: 'items' | 'events' | 'episode_notes' | 'lists' | 'list_entries'
  op: 'insert' | 'update' | 'delete'
  row_id: string
  payload: Record<string, unknown>
  created_at: string
  /** failed push attempts; quarantined after a few */
  attempts?: number
  last_error?: string
  /** server kept rejecting this row — skipped until the user retries */
  quarantined?: boolean
}

/** A normalized search result from any metadata provider */
export interface SearchResult {
  source: MetaSource
  source_id: string
  kind: MediaKind
  title: string
  /** untranslated title, when the provider returns a localized one */
  original_title?: string
  year: number | null
  poster_url: string | null
  overview: string | null
}
