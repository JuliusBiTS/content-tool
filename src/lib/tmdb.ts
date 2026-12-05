import { supabase } from './supabase'
import { tr, getLang, type Lang } from './i18n'
import type { SearchResult, SeasonMeta } from './types'


const IMG = 'https://image.tmdb.org/t/p'
export const tmdbPoster = (path: string | null, size = 'w342') =>
  path ? `${IMG}/${size}${path}` : null

interface TmdbSearchItem {
  id: number
  media_type: 'tv' | 'movie' | 'person'
  name?: string
  title?: string
  original_name?: string
  original_title?: string
  first_air_date?: string
  release_date?: string
  poster_path: string | null
  overview: string
}

/** The only way to call the TMDB proxy: it always carries the app's language. */
export async function callTmdb<T>(params: Record<string, string | number>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('tmdb-search', {
    // titles, descriptions and genres come back in the app's language
    body: { ...params, lang: getLang() },
  })
  if (error) throw error
  return data as T
}

const callFn = callTmdb

/** The language a detail/show answer really came in (older functions: German). */
export const responseLang = (data: { _language?: string } | null | undefined): Lang =>
  data?._language?.startsWith('en') ? 'en' : 'de'

/** Title-treatment logo: the app's language first, then English, then textless. */
export function pickLogo(logos: { file_path: string; iso_639_1: string | null }[] | undefined): string | null {
  const list = logos ?? []
  const byLang = (l: string | null) => list.find((x) => x.iso_639_1 === l)
  const chosen = byLang(getLang()) ?? byLang('en') ?? byLang(null) ?? list[0]
  return chosen ? tmdbPoster(chosen.file_path, 'w500') : null
}

/** The translatable part of a raw TMDB tv or movie answer. */
export interface TmdbLocalized {
  _language?: string
  name?: string
  title?: string
  overview?: string
  tagline?: string | null
  poster_path?: string | null
  genres?: { name: string }[]
  seasons?: { season_number: number; name: string }[]
  images?: { logos?: { file_path: string; iso_639_1: string | null }[] }
}

/** Episode numbers + names of one season (for matching imported watch histories). */
export async function getTvSeasonEpisodes(
  tvId: number | string,
  season: number,
): Promise<{ number: number; name: string }[]> {
  const d = await callFn<{ episodes?: { episode_number: number; name: string }[] }>({
    mode: 'season',
    id: String(tvId),
    season: String(season),
  })
  return (d.episodes ?? []).map((e) => ({ number: e.episode_number, name: e.name }))
}

export async function searchTmdb(query: string): Promise<SearchResult[]> {
  const data = await callFn<{ results: TmdbSearchItem[] }>({ mode: 'search', q: query })
  return (data.results ?? [])
    .filter((r) => r.media_type === 'tv' || r.media_type === 'movie')
    .map((r) => {
      const isTv = r.media_type === 'tv'
      const date = isTv ? r.first_air_date : r.release_date
      return {
        source: 'tmdb' as const,
        source_id: `${r.media_type}:${r.id}`,
        kind: (isTv ? 'series' : 'movie') as SearchResult['kind'],
        title: (isTv ? r.name : r.title) ?? tr('Unbenannt', 'Untitled'),
        original_title: (isTv ? r.original_name : r.original_title) || undefined,
        year: date ? Number(date.slice(0, 4)) : null,
        poster_url: tmdbPoster(r.poster_path),
        overview: r.overview || null,
      }
    })
}

interface TmdbCommon {
  _language?: string
  overview: string
  vote_average?: number
  genres?: { name: string }[]
}

interface TmdbTvDetail extends TmdbCommon {
  number_of_episodes: number
  first_air_date: string | null
  episode_run_time?: number[]
  created_by?: { name: string }[]
  seasons: { season_number: number; name: string; episode_count: number }[]
}

interface TmdbMovieDetail extends TmdbCommon {
  runtime: number | null
  release_date: string | null
  credits?: { crew?: { job: string; name: string }[] }
}

export interface MediaDetail {
  /** language the texts came in */
  language?: Lang
  overview: string | null
  year: number | null
  totalUnits: number | null
  seasons: SeasonMeta[]
  runtimeMinutes: number | null
  genres: string[]
  creators: string[]
  externalRating: number | null
}

/** source_id is "tv:123" or "movie:123". */
export async function getTmdbDetail(sourceId: string): Promise<MediaDetail> {
  const [type, id] = sourceId.split(':')
  const data = await callFn<TmdbTvDetail | TmdbMovieDetail>({ mode: 'detail', type, id })
  const genres = (data.genres ?? []).map((g) => g.name)
  const externalRating = data.vote_average ? Number(data.vote_average.toFixed(1)) : null

  if (type === 'tv') {
    const d = data as TmdbTvDetail
    return {
      language: responseLang(d),
      overview: d.overview || null,
      year: d.first_air_date ? Number(d.first_air_date.slice(0, 4)) : null,
      totalUnits: d.number_of_episodes || null,
      runtimeMinutes: d.episode_run_time?.[0] ?? null,
      genres,
      externalRating,
      creators: (d.created_by ?? []).map((c) => c.name),
      seasons: (d.seasons ?? [])
        .filter((s) => s.season_number > 0)
        .map((s) => ({
          number: s.season_number,
          name: s.name || tr(`Staffel ${s.season_number}`, `Season ${s.season_number}`),
          episodeCount: s.episode_count,
        })),
    }
  }

  const d = data as TmdbMovieDetail
  return {
    language: responseLang(d),
    overview: d.overview || null,
    year: d.release_date ? Number(d.release_date.slice(0, 4)) : null,
    totalUnits: d.runtime || null,
    runtimeMinutes: d.runtime || null,
    genres,
    externalRating,
    creators: (d.credits?.crew ?? [])
      .filter((c) => c.job === 'Director')
      .map((c) => c.name),
    seasons: [],
  }
}

// ---------- Discover ----------

export interface Provider {
  name: string
  logo: string | null
}

/** Flatrate streaming providers for a title in the given region. */
export async function getWatchProviders(
  sourceId: string,
  region = 'DE',
): Promise<Provider[]> {
  const [type, id] = sourceId.split(':')
  if (type !== 'tv' && type !== 'movie') return []
  const data = await callFn<{
    results?: Record<string, { flatrate?: { provider_name: string; logo_path: string }[] }>
  }>({ mode: 'providers', type, id })
  const list = data.results?.[region]?.flatrate ?? []
  return list.map((p) => ({ name: p.provider_name, logo: tmdbPoster(p.logo_path, 'w92') }))
}

export async function getRecommendations(sourceId: string): Promise<SearchResult[]> {
  const [type, id] = sourceId.split(':')
  if (type !== 'tv' && type !== 'movie') return []
  const data = await callFn<{
    recommendations?: { results: TmdbSearchItem[] }
    similar?: { results: TmdbSearchItem[] }
  }>({ mode: 'recommendations', type, id })
  const seen = new Set<number>()
  const rows: SearchResult[] = []
  for (const r of [
    ...(data.recommendations?.results ?? []),
    ...(data.similar?.results ?? []),
  ]) {
    if (seen.has(r.id)) continue
    seen.add(r.id)
    const isTv = type === 'tv'
    const date = isTv ? r.first_air_date : r.release_date
    rows.push({
      source: 'tmdb',
      source_id: `${type}:${r.id}`,
      kind: isTv ? 'series' : 'movie',
      title: (isTv ? r.name : r.title) ?? tr('Unbenannt', 'Untitled'),
      year: date ? Number(date.slice(0, 4)) : null,
      poster_url: tmdbPoster(r.poster_path),
      overview: r.overview || null,
    })
  }
  return rows
}

export async function getTrending(): Promise<SearchResult[]> {
  const data = await callFn<{ results: TmdbSearchItem[] }>({ mode: 'trending' })
  return (data.results ?? [])
    .filter((r) => r.media_type === 'tv' || r.media_type === 'movie')
    .map((r) => {
      const isTv = r.media_type === 'tv'
      const date = isTv ? r.first_air_date : r.release_date
      return {
        source: 'tmdb' as const,
        source_id: `${r.media_type}:${r.id}`,
        kind: (isTv ? 'series' : 'movie') as SearchResult['kind'],
        title: (isTv ? r.name : r.title) ?? tr('Unbenannt', 'Untitled'),
        year: date ? Number(date.slice(0, 4)) : null,
        poster_url: tmdbPoster(r.poster_path),
        overview: r.overview || null,
      }
    })
}
